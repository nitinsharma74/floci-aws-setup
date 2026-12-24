import base64
import boto3
import json
import logging
import os
import uuid
from datetime import datetime, timezone

from event_schema_validator import EventSchemaValidator

logger = logging.getLogger()
logger.setLevel(logging.INFO)

kinesis = boto3.client('kinesis')
stream_name = os.environ['KINESIS_STREAM_NAME']
validator = EventSchemaValidator()


def handler(event, context):
    try:
        raw = event.get('body') or ''
        # API Gateway encodes the body when the request has no JSON or text content type.
        body = json.loads(base64.b64decode(raw) if event.get('isBase64Encoded') else raw)
        json.dumps(body, allow_nan=False)  # Python reads NaN and Infinity, but they are not JSON and would break Athena
    except ValueError:
        body = None

    if not isinstance(body, dict):
        return {'statusCode': 400, 'body': json.dumps({'message': 'Request body must be a JSON object'})}

    body = validator.tag(body)
    body['processedAt'] = datetime.now(timezone.utc).isoformat()

    # Kinesis only takes a text key of 1 to 256 characters, and invalid events must still be stored.
    partition_key = str(body.get('accountId') or body.get('eventId') or uuid.uuid4())[:256]
    data = (json.dumps(body) + '\n').encode('utf-8')

    response = kinesis.put_record(
        StreamName=stream_name,
        Data=data,
        PartitionKey=partition_key,
    )

    logger.info(f"Event {body.get('eventId')} schemaStatus={body['schemaStatus']}")

    return {
        'statusCode': 202,
        'body': json.dumps({
            'message': 'Event accepted',
            'schemaStatus': body['schemaStatus'],
            'schemaErrors': body['schemaErrors'],
            'sequenceNumber': response['SequenceNumber'],
        }),
    }