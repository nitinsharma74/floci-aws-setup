# OpenSearch Movie Search Service

## Overview

An HTTP API finds movies by title, even with typos, and filters them by genre. The movies come from a MovieLens CSV file in S3, which a weekly job loads into OpenSearch.

```mermaid
flowchart LR
    client[Client] --> api[API Gateway] --> search[Search Lambda] --> domain[OpenSearch]
    bucket[S3: movies.csv] --> ingestion[Ingestion Lambda] --> domain
    schedule[EventBridge: Sundays 01:00 UTC] -.-> ingestion
```

## Request and response

Send `GET /movies/search` with `q`, `genre` or both:

| Parameter | Meaning |
| --- | --- |
| `q` | Words in the title, up to 200 characters. Every word must match, with small typos allowed. |
| `genre` | One exact genre, such as `Comedy`. Upper and lower case matter. |
| `limit` | Movies per page, from 1 to 100. The default is 20. |
| `cursor` | The `nextCursor` value from the page before. |
| `paginate` | `false` returns a single page without a cursor. |

```json
{
  "query": "toy stroy",
  "genre": null,
  "total": 1,
  "movies": [
    {
      "movieId": 1,
      "title": "Toy Story (1995)",
      "genres": ["Adventure", "Animation", "Children", "Comedy", "Fantasy"]
    }
  ],
  "nextCursor": null
}
```

`total` counts matches on all pages. To get the next page, repeat the request with the same parameters plus `cursor`, until `nextCursor` is `null`.

The first request takes a point-in-time snapshot of the index, and later pages read from it. A reload in between cannot shift the results. Each page keeps the snapshot for another five minutes.

## How the data flows

**Searching:** API Gateway passes the request to the search Lambda, which queries OpenSearch and returns JSON. Title matches are sorted by relevance, and genre-only searches by movie ID.

**Loading:** every Sunday at 01:00 UTC, EventBridge starts the ingestion Lambda. It creates the index if needed, reads the CSV, and writes the movies in groups of 500.

- Uploading a file does not start a load. It waits for the schedule or a manual run.
- Movies are stored by ID, so loading the same file again updates them without making duplicates.
- A movie removed from the CSV stays in the index.

## When something fails

| Status | Meaning |
| --- | --- |
| 400 | A parameter is wrong, or the cursor does not fit the search. |
| 410 | The snapshot expired. Start the search again without a cursor. |
| 503 | OpenSearch is unavailable, or returned incomplete results. |
| 504 | The search took too long. Try again. |

A load fails if any movie cannot be indexed, and its log shows the first five errors. Lambda retries a failed scheduled load twice. Repeating a load is safe.

## Stored data

| Place | Holds |
| --- | --- |
| `movies-data-bucket` | The source file, `raw/movies.csv`, with the columns `movieId`, `title` and `genres` |
| `movies` index | One document per movie, with its ID, title and list of genres |

Titles are split into words for searching. Genres are kept whole, which is why they must match exactly.

The domain runs OpenSearch 2.11 on one `t3.small.search` node with 10 GiB of storage. It accepts only HTTPS on AWS and encrypts what it stores. Changing the encryption setting on a deployed domain can replace it, so run `cdk diff` first.

## Permissions

| Role | Action | Path | For |
| --- | --- | --- | --- |
| Both Lambdas | `es:DescribeDomain` | The domain | Finding its address |
| Search | `es:ESHttpPost` | `/movies/_search/point_in_time` | Taking a snapshot |
| | `es:ESHttpPost` | `/_search`, `/movies/_search` | Searching with and without a snapshot |
| | `es:ESHttpDelete` | `/_search/point_in_time` | Closing a snapshot |
| Ingestion | `es:ESHttpHead`, `es:ESHttpPut` | `/movies` | Checking for the index and creating it |
| | `es:ESHttpPost` | `/_bulk` | Writing movies |

The ingestion Lambda can also read the movies bucket. `/_search` and `/_bulk` are not tied to one index, so IAM alone does not limit these roles to `movies`.

The API has no login, so anyone with the URL can search.

## Try it

[Deploy the stack and load the movies](https://nitinsharma74.github.io/floci-aws-setup/#run-locally) first. It sets `MOVIES_SEARCH_URL`.

```bash
# Search with a typo and a genre.
curl -sS --get "$MOVIES_SEARCH_URL" \
  --data-urlencode 'q=toy stroy' --data-urlencode 'genre=Comedy'

# Count the movies in OpenSearch itself, from inside its container.
docker exec "$(docker ps -qf name=movies-search)" \
  curl -sS 'http://localhost:9200/movies/_count?pretty'

# Open a small search page at http://127.0.0.1:8000.
python3 scripts/opensearch-service/search_demo.py --url "$MOVIES_SEARCH_URL"
```

## Load test

```bash
python3 scripts/opensearch-service/load_test.py 1000 \
  --url "$MOVIES_SEARCH_URL" --workers 15
```

It cycles through 39 title and genre searches, each with `paginate=false` so that no snapshots pile up. Add `--query` or `--genre` to repeat a single search.

One local run of 10,000 searches with 15 workers had no failures and handled 49.8 requests a second. Half finished within 81 ms, but the slowest 1% took over 6.5 seconds. That measures Floci on one laptop, not AWS.

## Limits and next steps

- One node and no replicas means no backup copy, and one copy answers every search. Extra nodes help only once the index has replicas to put on them.
- To scale, change one thing at a time and repeat the load test: a larger node first, then more nodes with replicas.
- For production, AWS recommends three Availability Zones, dedicated master nodes and at least two replicas.
- Search matches spelling, not meaning.
- Planned: suggestions while typing.
