import base64
import boto3
import logging
import os
import time

logger = logging.getLogger()
logger.setLevel(logging.INFO)

firehose = boto3.client('firehose')
delivery_stream_name = os.environ['FIREHOSE_DELIVERY_STREAM_NAME']

MAX_CALL_BYTES = 4 * 1024 * 1024  # PutRecordBatch limit
RETRY_DELAYS = (0.2, 1, 3)


def send(records):
    """Send (sequence number, data) pairs, retrying only the refused ones. Returns the first pair that never got through."""
    for delay in (*RETRY_DELAYS, None):
        response = firehose.put_record_batch(
            DeliveryStreamName=delivery_stream_name,
            Records=[{'Data': data} for _, data in records],
        )
        if not response.get('FailedPutCount'):
            return None

        refused = [(record, result) for record, result in zip(records, response['RequestResponses']) if result.get('ErrorCode')]
        records = [record for record, _ in refused]
        logger.warning(f'Firehose refused {len(records)} records, first error: {refused[0][1]}')
        if delay:
            time.sleep(delay)
    return records[0]


def handler(event, context):
    chunks, size = [[]], 0

    for record in event['Records']:
        data = base64.b64decode(record['kinesis']['data'])
        if chunks[-1] and size + len(data) > MAX_CALL_BYTES:
            chunks.append([])
            size = 0
        chunks[-1].append((record['kinesis']['sequenceNumber'], data))
        size += len(data)

    for chunk in chunks:
        failed = send(chunk) if chunk else None
        if failed:
            # Lambda retries from this record on, so the ones before it are not sent twice.
            return {'batchItemFailures': [{'itemIdentifier': failed[0]}]}

    logger.info(f'Sent {len(event["Records"])} records to Firehose')
    return {'batchItemFailures': []}
