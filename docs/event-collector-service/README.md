# Event Collector Service

## Overview

Apps send events, such as card payments, to an HTTP API. The service checks each event, keeps it in order per account, and stores it in S3, where you can query it with SQL.

```mermaid
flowchart LR
    A[Client] --> B[API Gateway] --> C[Ingestion Lambda] --> D[Kinesis] --> E[Forwarder Lambda] --> F[Firehose] --> G[S3]
    G --> I[Athena]
    H[Glue] -.->|Table schema| I
```

## Request and response

Send one event per request to `POST /events`:

```json
{
  "eventType": "bank_transaction",
  "eventId": "evt-1",
  "transactionId": "txn-1",
  "accountId": "account-1",
  "cardId": "card-1",
  "merchantId": "amazon",
  "transactionType": "PURCHASE",
  "channel": "ECOMMERCE",
  "amount": 125.50,
  "currency": "USD",
  "country": "US",
  "deviceId": "device-1",
  "ipAddress": "10.0.0.1",
  "timestamp": "2026-09-14T19:30:00Z",
  "expectedFraud": false
}
```

| Status | Meaning |
| --- | --- |
| 202 | Kinesis has the event. It may take another minute to reach S3. |
| 400 | The body is not a valid JSON object. Nothing is stored. |

Every field is required. An event with a missing or badly typed field still gets a 202. It is stored with the reasons, so you can find broken producers later:

```json
{
  "schemaStatus": "invalid",
  "schemaErrors": ["Missing required field: accountId"]
}
```

`expectedFraud` is a label for test data. Real clients would not know it.

## How the data flows

1. **The ingestion Lambda** validates the event, adds `schemaStatus`, `schemaErrors` and `processedAt`, and writes it to Kinesis. The account ID is the partition key, so events for one account stay in order.
2. **Kinesis** separates receiving events from storing them. If storage were the only goal, the Lambda could write straight to Firehose. Kinesis also keeps events for a while and lets several consumers read them independently.
3. **The forwarder Lambda** receives up to 100 records at a time and sends them to Firehose. It starts from the latest record, so it skips anything written before it was deployed.
4. **Firehose** collects events for 60 seconds or 5 MB, whichever comes first, and writes them to S3 as one GZIP file. This avoids one small file per event.

On AWS, Firehose can read from Kinesis directly, without the forwarder. It is here because Floci does not set up that connection correctly.

## When something fails

Kinesis delivers each shard in order, so a batch that keeps failing would hold up every event behind it.

1. The forwarder resends only the records Firehose refused, after 0.2, 1 and 3 seconds.
2. If a record still fails, Kinesis delivery starts again from that record. If the whole call failed, the batch is split in two to isolate the bad record.
3. After 5 retries, the failed records go to `aws/lambda/` in the raw events bucket, and the stream moves on.

Nothing watches `aws/lambda/` yet, so check it by hand and resend those events. A retry can store an event twice: use `eventId` to remove duplicates.

## Stored data

| Bucket | Path | Holds |
| --- | --- | --- |
| `event-collector-service-raw-events` | `events/year=…/month=…/day=…/hour=…/` | Events |
| | `errors/` | Files Firehose could not deliver |
| | `aws/lambda/` | Records the forwarder gave up on |
| `event-collector-service-athena-results` | `results/` | Query output |

The Glue table `event_collector.raw_events` tells Athena where the files are and which columns they have. Athena then reads them straight from S3.

`amount` and `expectedFraud` are stored as text, because an invalid event may hold the wrong type. Convert them in the query:

```sql
SELECT accountId, sum(TRY_CAST(amount AS double)) AS total
FROM event_collector.raw_events
WHERE schemaStatus = 'valid'
GROUP BY accountId;
```

## Permissions

| Role | Can |
| --- | --- |
| Ingestion Lambda | Write to the Kinesis stream |
| Forwarder Lambda | Read the stream, write to Firehose, and write failed records to the raw events bucket |
| Firehose | Read and write the raw events bucket. It looks up the bucket's location and lists unfinished uploads |

The API has no login, so anyone with the URL can send events.

## Try it

[Deploy the stack](https://nitinsharma74.github.io/floci-aws-setup/#run-locally) first. It sets `EVENTS_URL`.

```bash
# Send an event. It is incomplete, so the reply lists the missing fields.
curl -i "$EVENTS_URL" -H 'Content-Type: application/json' \
  -d '{"eventId": "evt-1", "accountId": "account-1", "amount": 125.50}'

# After a minute, look for the file.
aws s3 ls s3://event-collector-service-raw-events --recursive

# Query it.
QUERY_ID=$(aws athena start-query-execution \
  --query-string 'SELECT eventId, schemaStatus FROM raw_events LIMIT 10' \
  --query-execution-context Database=event_collector \
  --work-group event-collector-service-workgroup \
  --query QueryExecutionId --output text)
aws athena get-query-results --query-execution-id "$QUERY_ID"
```

If the results are not ready, wait a few seconds and run the last command again.

## Load test

The script sends made-up card payments, and marks some as fraud:

```bash
python3 -m venv .venv && .venv/bin/pip install requests
.venv/bin/python scripts/event-collector-service/load_test.py 1000 \
  --url "$EVENTS_URL" --workers 20 --fraud-rate 0.02
```

Repeat it with more workers until errors or latency climb. One local run of 1,000 events with 20 workers handled 44.5 requests a second, with 14 failures. That measures Floci on one laptop, not AWS.

A timeout means the client stopped waiting. The event may still have been stored.

## Limits and next steps

- Every query reads all the files, because the table has no partitions. Partitions and Parquet files would make queries faster and cheaper.
- There are no alarms for failed records.
- A fraud detector could read the same stream without changing how events come in.
- Planned: one copy of the stack in each of `us-east-1`, `eu-central-1` and `ap-south-1`, with Route 53 sending callers to a region by location. There would be no automatic failover between regions.
