import base64
import json
import os
from pathlib import Path
import sys
import unittest
from unittest.mock import Mock, patch

sys.path.insert(0, str(Path(__file__).resolve().parents[2] / 'stacks/event-collector-service-stack/lambda/event-processor-lambda'))
with patch.dict(sys.modules, boto3=Mock()), patch.dict(os.environ, KINESIS_STREAM_NAME='events'):
    import event_processor_lambda_handler as processor


class EventProcessorTests(unittest.TestCase):
    def setUp(self):
        self.kinesis = Mock()
        self.kinesis.put_record.return_value = {'SequenceNumber': '1'}
        for name, value in (('kinesis', self.kinesis), ('logger', Mock())):
            patcher = patch.object(processor, name, value)
            patcher.start()
            self.addCleanup(patcher.stop)

    def send(self, body):
        response = processor.handler({'body': body}, None)
        return response['statusCode'], json.loads(response['body'])

    def test_values_that_are_not_json_are_refused(self):
        for value in ('NaN', 'Infinity', '-Infinity', '1e999', '[NaN]'):
            with self.subTest(value):
                self.assertEqual(self.send('{"amount": %s}' % value)[0], 400)
        self.kinesis.put_record.assert_not_called()

    def test_base64_bodies_are_decoded(self):
        for body, status in ((b'{"accountId": "a"}', 202), (b'\xff', 400)):
            reply = processor.handler({'isBase64Encoded': True, 'body': base64.b64encode(body).decode()}, None)
            self.assertEqual(reply['statusCode'], status)
        self.assertEqual(self.kinesis.put_record.call_args.kwargs['PartitionKey'], 'a')

    def test_invalid_account_ids_are_tagged_and_stored(self):
        for account, key in ((123, '123'), (None, 'evt-1'), ('', 'evt-1'), ({'id': 1}, "{'id': 1}"), ('a' * 300, 'a' * 256)):
            with self.subTest(account=account):
                status, reply = self.send(json.dumps({'accountId': account, 'eventId': 'evt-1'}))
                sent = self.kinesis.put_record.call_args.kwargs
                self.assertEqual((status, reply['schemaStatus']), (202, 'invalid'))
                self.assertEqual(sent['PartitionKey'], key)
                self.assertEqual(json.loads(sent['Data'])['accountId'], account)

    def test_missing_ids_get_a_random_key(self):
        self.assertEqual(self.send('{}')[0], 202)
        self.assertTrue(self.kinesis.put_record.call_args.kwargs['PartitionKey'])

    def test_text_account_id_is_the_key(self):
        self.send('{"accountId": "account-1", "eventId": "evt-1"}')
        self.assertEqual(self.kinesis.put_record.call_args.kwargs['PartitionKey'], 'account-1')

    def test_body_that_is_not_an_object_is_rejected(self):
        for body in ('not json', '[]', 'null', '"text"', '', None):
            with self.subTest(body=body):
                self.assertEqual(self.send(body)[0], 400)
        self.kinesis.put_record.assert_not_called()


if __name__ == '__main__':
    unittest.main()
