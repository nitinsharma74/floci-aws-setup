import * as cdk from 'aws-cdk-lib';
import { Match, Template } from 'aws-cdk-lib/assertions';
import { EventCollectorServiceStack } from '../lib/event-collector-service-stack';

test('Test Stack Created', () => {
  const app = new cdk.App();
  const stack = new EventCollectorServiceStack(app, 'MyEventCollectorServiceStack');
  const template = Template.fromStack(stack);

  template.resourceCountIs('AWS::S3::Bucket', 2);

  template.hasResourceProperties('AWS::S3::Bucket', {
    BucketName: 'event-collector-service-raw-events',
  });

  template.hasResourceProperties('AWS::S3::Bucket', {
    BucketName: 'event-collector-service-athena-results',
  });

  template.resourceCountIs('AWS::Kinesis::Stream', 1);

  template.hasResourceProperties('AWS::Kinesis::Stream', {
    Name: 'event-collector-service-events-stream',
    StreamModeDetails: {
      StreamMode: 'ON_DEMAND',
    },
  });

  template.hasResourceProperties('AWS::IAM::Role', {
    AssumeRolePolicyDocument: {
      Statement: Match.arrayWith([
        Match.objectLike({
          Effect: 'Allow',
          Principal: {
            Service: 'firehose.amazonaws.com',
          },
          Action: 'sts:AssumeRole',
        }),
      ]),
    },
  });

  template.resourceCountIs('AWS::KinesisFirehose::DeliveryStream', 1);

  template.hasResourceProperties('AWS::KinesisFirehose::DeliveryStream', {
    DeliveryStreamName: 'event-collector-service-events-delivery-stream',
    DeliveryStreamType: 'DirectPut',
    ExtendedS3DestinationConfiguration: Match.objectLike({
      BufferingHints: {
        IntervalInSeconds: 60,
        SizeInMBs: 5,
      },
      CompressionFormat: 'GZIP',
      Prefix: 'events/year=!{timestamp:yyyy}/month=!{timestamp:MM}/day=!{timestamp:dd}/hour=!{timestamp:HH}/',
      ErrorOutputPrefix: 'errors/!{firehose:error-output-type}/year=!{timestamp:yyyy}/month=!{timestamp:MM}/day=!{timestamp:dd}/',
    }),
  });

  template.resourceCountIs('AWS::Lambda::Function', 2);

  template.hasResourceProperties('AWS::Lambda::Function', {
    FunctionName: 'event-collector-service-events-processing-lambda',
    Runtime: 'python3.13',
    Handler: 'event_processor_lambda_handler.handler',
    Timeout: 10,
    MemorySize: 256,
    Environment: {
      Variables: Match.objectLike({
        KINESIS_STREAM_NAME: Match.anyValue(),
      }),
    },
  });

  template.hasResourceProperties('AWS::Lambda::Function', {
    FunctionName: 'event-collector-service-kinesis-to-firehose-lambda',
    Runtime: 'python3.13',
    Handler: 'kinesis_to_firehose_lambda_handler.handler',
    Timeout: 60,
    MemorySize: 256,
    Environment: {
      Variables: Match.objectLike({
        FIREHOSE_DELIVERY_STREAM_NAME: Match.anyValue(),
      }),
    },
  });

  template.hasResourceProperties('AWS::Lambda::EventSourceMapping', {
    StartingPosition: 'LATEST',
    BatchSize: 100,
    BisectBatchOnFunctionError: true,
    FunctionResponseTypes: ['ReportBatchItemFailures'],
    MaximumRetryAttempts: 5,
    DestinationConfig: { OnFailure: { Destination: Match.anyValue() } },
    EventSourceArn: Match.anyValue(),
    FunctionName: Match.anyValue(),
  });

  template.hasResourceProperties('AWS::IAM::Policy', {
    PolicyDocument: {
      Statement: Match.arrayWith([
        Match.objectLike({
          Effect: 'Allow',
          Action: Match.arrayWith([
            'kinesis:PutRecord',
            'kinesis:PutRecords',
          ]),
        }),
      ]),
    },
  });

  template.hasResourceProperties('AWS::IAM::Policy', {
    PolicyDocument: {
      Statement: Match.arrayWith([
        Match.objectLike({
          Effect: 'Allow',
          Action: Match.arrayWith([
            'firehose:PutRecord',
            'firehose:PutRecordBatch',
          ]),
        }),
      ]),
    },
  });

  template.hasResourceProperties('AWS::IAM::Policy', {
    PolicyDocument: {
      Statement: Match.arrayWith([
        Match.objectLike({
          Effect: 'Allow',
          Action: Match.arrayWith([
            'kinesis:GetRecords',
            'kinesis:GetShardIterator',
          ]),
        }),
      ]),
    },
  });

  template.hasResourceProperties('AWS::IAM::Policy', {
    PolicyName: Match.stringLikeRegexp('^FirehoseRole'),
    PolicyDocument: {
      Statement: [Match.objectLike({ Action: Match.arrayWith(['s3:GetBucket*', 's3:List*', 's3:PutObject', 's3:Abort*']) })],
    },
  });

  template.resourceCountIs('AWS::ApiGatewayV2::Api', 1);

  template.hasResourceProperties('AWS::ApiGatewayV2::Api', {
    Name: 'event-collector-api',
    ProtocolType: 'HTTP',
  });

  template.resourceCountIs('AWS::ApiGatewayV2::Integration', 1);

  template.hasResourceProperties('AWS::ApiGatewayV2::Integration', {
    IntegrationType: 'AWS_PROXY',
    PayloadFormatVersion: '2.0',
  });

  template.resourceCountIs('AWS::ApiGatewayV2::Route', 1);

  template.hasResourceProperties('AWS::ApiGatewayV2::Route', {
    RouteKey: 'POST /events',
    AuthorizationType: 'NONE',
  });

  template.hasResourceProperties('AWS::ApiGatewayV2::Stage', {
    StageName: '$default',
    AutoDeploy: true,
  });

  template.resourceCountIs('AWS::Glue::Database', 1);

  template.hasResourceProperties('AWS::Glue::Database', {
    DatabaseInput: {
      Name: 'event_collector',
    },
  });

  template.resourceCountIs('AWS::Glue::Table', 1);

  template.hasResourceProperties('AWS::Glue::Table', {
    DatabaseName: Match.anyValue(),
    TableInput: {
      Name: 'raw_events',
      TableType: 'EXTERNAL_TABLE',
      Parameters: {
        classification: 'json',
        compressionType: 'gzip',
      },
      StorageDescriptor: Match.objectLike({
        Location: Match.anyValue(),
        InputFormat: 'org.apache.hadoop.mapred.TextInputFormat',
        OutputFormat: 'org.apache.hadoop.hive.ql.io.HiveIgnoreKeyTextOutputFormat',
        Columns: [
          { Name: 'eventType', Type: 'string' },
          { Name: 'eventId', Type: 'string' },
          { Name: 'transactionId', Type: 'string' },
          { Name: 'accountId', Type: 'string' },
          { Name: 'cardId', Type: 'string' },
          { Name: 'merchantId', Type: 'string' },
          { Name: 'transactionType', Type: 'string' },
          { Name: 'channel', Type: 'string' },
          { Name: 'amount', Type: 'string' },
          { Name: 'currency', Type: 'string' },
          { Name: 'country', Type: 'string' },
          { Name: 'deviceId', Type: 'string' },
          { Name: 'ipAddress', Type: 'string' },
          { Name: 'timestamp', Type: 'string' },
          { Name: 'expectedFraud', Type: 'string' },
          { Name: 'schemaStatus', Type: 'string' },
          { Name: 'schemaErrors', Type: 'array<string>' },
          { Name: 'processedAt', Type: 'string' },
        ],
        SerdeInfo: {
          SerializationLibrary: 'org.openx.data.jsonserde.JsonSerDe',
        },
      }),
      PartitionKeys: [],
    },
  });

  template.resourceCountIs('AWS::Athena::WorkGroup', 1);

  template.hasResourceProperties('AWS::Athena::WorkGroup', {
    Name: 'event-collector-service-workgroup',
    WorkGroupConfiguration: {
      EnforceWorkGroupConfiguration: true,
      ResultConfiguration: {
        OutputLocation: Match.anyValue(),
      },
    },
  });
});