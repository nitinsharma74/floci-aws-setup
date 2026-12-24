import os
from pathlib import Path
import sys
import unittest
from unittest.mock import Mock, patch

sys.path.insert(0, str(Path(__file__).resolve().parents[2] / 'stacks/opensearch-service-stack/lambda/opensearch_ingestion_lambda'))
with patch.dict(sys.modules, boto3=Mock(), opensearchpy=Mock()), patch.dict(os.environ, MOVIES_BUCKET='movies', OPENSEARCH_DOMAIN='movies-search'):
    import opensearch_ingestion_lambda as ingestion


class IngestionTests(unittest.TestCase):
    def run_with(self, result):
        with patch.object(ingestion, 'create_opensearch_client'), patch.object(ingestion, 'read_movies_from_s3', return_value=[]), \
                patch.object(ingestion, 'logger'), patch.object(ingestion.helpers, 'bulk', return_value=result):
            return ingestion.handler({}, None)

    def test_reports_indexed_movies(self):
        self.assertIn('"indexed": 3', self.run_with((3, []))['body'])

    def test_fails_when_a_movie_is_not_indexed(self):
        with self.assertRaisesRegex(RuntimeError, '1 movies'):
            self.run_with((2, [{'index': {'_id': '3', 'status': 400}}]))


if __name__ == '__main__':
    unittest.main()
