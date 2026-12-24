import base64
import os
from pathlib import Path
import sys
import unittest
from unittest.mock import Mock, patch

sys.path.insert(0, str(Path(__file__).resolve().parents[2] / 'stacks/event-collector-service-stack/lambda/kinesis-to-firehose-lambda'))
with patch.dict(sys.modules, boto3=Mock()), patch.dict(os.environ, FIREHOSE_DELIVERY_STREAM_NAME='delivery'):
    import kinesis_to_firehose_lambda_handler as forwarder


class ForwarderTests(unittest.TestCase):
    def setUp(self):
        self.sent = []
        self.refuse = lambda data, call: False
        self.firehose = Mock()
        self.firehose.put_record_batch.side_effect = self.put
        for name, value in (('firehose', self.firehose), ('logger', Mock()), ('time', Mock())):
            patcher = patch.object(forwarder, name, value)
            patcher.start()
            self.addCleanup(patcher.stop)

    def put(self, DeliveryStreamName, Records):
        self.sent.append([r['Data'] for r in Records])
        results = [{'ErrorCode': 'ServiceUnavailableException'} if self.refuse(r['Data'], len(self.sent)) else {'RecordId': '1'} for r in Records]
        return {'FailedPutCount': sum('ErrorCode' in r for r in results), 'RequestResponses': results}

    def forward(self, *data):
        return forwarder.handler({'Records': [
            {'kinesis': {'sequenceNumber': str(i), 'data': base64.b64encode(d).decode()}} for i, d in enumerate(data)
        ]}, None)

    def test_sends_everything_in_one_call(self):
        self.assertEqual(self.forward(b'a', b'b'), {'batchItemFailures': []})
        self.assertEqual(self.sent, [[b'a', b'b']])

    def test_retries_only_refused_records(self):
        self.refuse = lambda data, call: data == b'b' and call == 1
        self.assertEqual(self.forward(b'a', b'b', b'c'), {'batchItemFailures': []})
        self.assertEqual(self.sent, [[b'a', b'b', b'c'], [b'b']])

    def test_reports_the_first_record_that_never_gets_through(self):
        self.refuse = lambda data, call: data in (b'b', b'c')
        self.assertEqual(self.forward(b'a', b'b', b'c'), {'batchItemFailures': [{'itemIdentifier': '1'}]})
        self.assertEqual(len(self.sent), 1 + len(forwarder.RETRY_DELAYS))

    def test_splits_calls_over_four_megabytes(self):
        self.assertEqual(self.forward(*[b'x' * 1_000_000] * 5), {'batchItemFailures': []})
        self.assertEqual([len(call) for call in self.sent], [4, 1])

    def test_empty_batch(self):
        self.assertEqual(self.forward(), {'batchItemFailures': []})
        self.assertEqual(self.sent, [])


if __name__ == '__main__':
    unittest.main()
