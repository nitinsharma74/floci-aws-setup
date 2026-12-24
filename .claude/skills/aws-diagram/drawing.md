# The design file

`docs/_data/designs/<slug>.json`. `design_test.py` checks the fields, positions, links, logos and limits below.
It cannot tell whether the facts are right or the picture reads well.

| Field | Meaning |
| --- | --- |
| `title`, `summary` | Shown on the page and on Home. Keep the summary to one or two short sentences |
| `source` | Optional path of the CDK stack. Without it, the footer links to the page's own folder |
| `nodes` | The services. "Walk through" and phones follow this order, so list the main path first |
| `links` | What moves between them |
| `run` | Optional steps to deploy the design in Floci, for Home: `[{ "say": "...", "code": "..." }]`. Leave out the setup all designs share |
| `questions` | Optional, about five. The page shows them as self-checks |

## Nodes

```json
{
  "id": "api", "service": "api-gateway", "name": "API Gateway", "at": [1, 0], "number": 2,
  "role": "receives requests",
  "text": "Passes each request to the search Lambda.",
  "settings": { "Route": "GET /movies/search" }
}
```

- `service` is the name of the logo file, or `client`.
- `at` is `[column, row]`, counted from 0. Put the main path in row 0, left to right. Put helpers in row 1, under or
  next to the service they belong to. The drawing fills the right part of the page, about as wide as it is tall:
  up to 5 columns and 2 rows, or 3 by 3, read best. A row may run right to left to continue the one above.
- `number` is the step on the main path. Use each number once, and leave it out for helpers.
- `role` is a few words under the name, at most 22 characters. `text` is one to three sentences.
- `settings` (optional) are names and limits, as text.
- `screen` (optional) is up to four lines of at most 16 characters on the display of `client`, `athena`, `glue` and `eventbridge`.
- `notes` (optional) are short labels on the open machine: up to three for `firehose`, one for the others.
- `"size": "small"` (optional) is for a minor copy, such as a results bucket.

## Links

`{ "from": "api", "to": "search", "kind": "data" }`, with an optional `label`, which the drawing shows for replies and links between rows.

| `kind` | Use | Drawn as |
| --- | --- | --- |
| `data` | Requests, records, files | Red light |
| `batch` | Groups of records | Red dashes |
| `query` | Reads and query results | Grey light |
| `reply` | A response | Thin line round the front |
| `trigger` | Starts something, carries no data | Dotted line |
| `lookup` | Metadata only | Dotted line |

Services next to each other in a row get a straight cable. Longer links go round the front, and links between rows go
through the gap, so keep linked services close. A link may not run under another service in the same column.

## Questions

`{ "ask": "...", "answer": "...", "node": "stream", "section": "why-kinesis" }`

Ask what an engineer would ask about the design: why a part is there, what a reply promises, what happens when something
fails. The answer is two to four sentences and must be backed by the README; `section` is the id of the heading that
covers it, and `node` is the service to show.

# A new machine

White line drawings of computer hardware, with red only for traffic and small lights. `docs/assets/diagram/`:

| File | Holds |
| --- | --- |
| `machines.js` | The machines, one per service, and the cables |
| `layout.js` | Positions, cable routes and the camera, for wide screens and phones |
| `mesh.js`, `engine.js` | Shapes and textures, and the WebGL drawing. Rarely changed |
| `stage.js` | Labels, opening, controls and the animation clock |

Add an entry to `MACHINES` under the service's slug, copying the closest one. `size` is half width, half depth and height;
stay within about 2.5, 1.8 and 4. `M.with({ off: [x, y, z] }, ...)` says how far a part moves when the machine opens.

- Pick real computer hardware that says what the service does, and that nobody would mix up with the others.
- Put the logo on a flat front face, about 1 unit wide. If a detail does not help recognition, leave it out.
- Look at it with the labels hidden, closed and open.
