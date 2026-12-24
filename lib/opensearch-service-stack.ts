import * as cdk from 'aws-cdk-lib';
import { Domain, EngineVersion } from 'aws-cdk-lib/aws-opensearchservice';
import { Code, Function, Runtime } from 'aws-cdk-lib/aws-lambda';
import { Bucket } from 'aws-cdk-lib/aws-s3';
import { Rule, Schedule } from 'aws-cdk-lib/aws-events';
import { LambdaFunction } from 'aws-cdk-lib/aws-events-targets';
import { Construct } from 'constructs';
import { HttpApi, HttpMethod } from 'aws-cdk-lib/aws-apigatewayv2';
import { HttpLambdaIntegration } from 'aws-cdk-lib/aws-apigatewayv2-integrations';
import { PolicyStatement } from 'aws-cdk-lib/aws-iam';

export class OpensearchServiceStack extends cdk.Stack {
  constructor(scope: Construct, id: string, props?: cdk.StackProps) {
    super(scope, id, props);

    const domainName = 'movies-search';

    // S3 bucket to store the movies dataset
    const rawBucket = new Bucket(this, 'MoviesDataBucket', {
      bucketName: 'movies-data-bucket',
      removalPolicy: cdk.RemovalPolicy.DESTROY,
    });

    // OpenSearch cluster
    const searchDomain = new Domain(this, 'MoviesSearchDomain', {
      // Name of the OpenSearch domain
      domainName,
      // OpenSearch engine version
      version: EngineVersion.OPENSEARCH_2_11,
      // Compute configuration for the cluster
      capacity: {
        // Number of data nodes
        dataNodes: 1,
        // Instance type used by each data node
        dataNodeInstanceType: 't3.small.search',
        // Disable Multi-AZ with Standby for this single-node development cluster
        multiAzWithStandbyEnabled: false,
      },
      // EBS = Elastic Block Store, used to persist OpenSearch data
      ebs: {
        // Attach EBS-backed storage to the OpenSearch node
        enabled: true,
        // Size of the EBS volume in GiB
        volumeSize: 10,
      },
      enforceHttps: true,
      nodeToNodeEncryption: true,
      encryptionAtRest: { enabled: true },
      // Delete the domain when the stack is destroyed
      removalPolicy: cdk.RemovalPolicy.DESTROY,
    });

    // Lambda runs on x86 here. Ask pip for x86 packages, or a Mac with an ARM chip bundles its own.
    const bundling: cdk.BundlingOptions = {
      image: Runtime.PYTHON_3_13.bundlingImage,
      command: [
        'bash',
        '-c',
        'pip install -r requirements.txt -t /asset-output --platform manylinux2014_x86_64 --only-binary=:all: && cp -au . /asset-output',
      ],
    };

    const ingestionLambda = new Function(this, 'IngestionLambda', {
      functionName: 'opensearch-stack-ingestion-lambda',
      runtime: Runtime.PYTHON_3_13,
      handler: 'opensearch_ingestion_lambda.handler',
      timeout: cdk.Duration.minutes(15),
      memorySize: 512,
      code: Code.fromAsset(
        'stacks/opensearch-service-stack/lambda/opensearch_ingestion_lambda',
        { bundling },
      ),
      environment: {
        // Floci's CloudFormation Ref can return a synthetic ID for this domain.
        OPENSEARCH_DOMAIN: domainName,
        OPENSEARCH_INDEX: 'movies',
        MOVIES_BUCKET: rawBucket.bucketName,
        MOVIES_KEY: 'raw/movies.csv',
      },
    });

    // EventBridge scheduled rules use UTC: every Sunday at 01:00.
    new Rule(this, 'WeeklyMoviesIngestionRule', {
      description: 'Ingest movies every Sunday at 01:00 UTC',
      schedule: Schedule.cron({ minute: '0', hour: '1', weekDay: 'SUN' }),
      targets: [new LambdaFunction(ingestionLambda)],
    });

    // Lambda responsible for searching movies
    const searchLambda = new Function(this, 'SearchLambda', {
      functionName: 'opensearch-stack-search-lambda',
      runtime: Runtime.PYTHON_3_13,
      handler: 'opensearch_search_lambda.handler',
      timeout: cdk.Duration.seconds(25),
      memorySize: 512,
      code: Code.fromAsset(
        'stacks/opensearch-service-stack/lambda/opensearch_search_lambda',
        { bundling },
      ),
      environment: {
        OPENSEARCH_DOMAIN: domainName,
        OPENSEARCH_INDEX: 'movies',
      },
    });

    // Ingestion Lambda needs to read the movies dataset from S3
    rawBucket.grantRead(ingestionLambda);

    // Ingestion finds the domain, creates the index if it is missing, and writes through the root bulk endpoint.
    ingestionLambda.addToRolePolicy(new PolicyStatement({
      actions: ['es:DescribeDomain'],
      resources: [searchDomain.domainArn],
    }));
    ingestionLambda.addToRolePolicy(new PolicyStatement({
      actions: ['es:ESHttpHead', 'es:ESHttpPut'],
      resources: [`${searchDomain.domainArn}/movies`],
    }));
    ingestionLambda.addToRolePolicy(new PolicyStatement({
      actions: ['es:ESHttpPost'],
      resources: [`${searchDomain.domainArn}/_bulk`],
    }));

    // PIT searches use root endpoints; restrict each verb to its specific path.
    searchLambda.addToRolePolicy(new PolicyStatement({
      actions: ['es:DescribeDomain'],
      resources: [searchDomain.domainArn],
    }));
    searchLambda.addToRolePolicy(new PolicyStatement({
      actions: ['es:ESHttpPost'],
      resources: [
        `${searchDomain.domainArn}/movies/_search/point_in_time`,
        `${searchDomain.domainArn}/_search`,
        `${searchDomain.domainArn}/movies/_search`,
      ],
    }));
    searchLambda.addToRolePolicy(new PolicyStatement({
      actions: ['es:ESHttpDelete'],
      resources: [`${searchDomain.domainArn}/_search/point_in_time`],
    }));

    const searchApi = new HttpApi(this, 'MoviesSearchApi', {
      apiName: 'movies-search-api',
    });
    searchApi.addRoutes({
      path: '/movies/search',
      methods: [HttpMethod.GET],
      integration: new HttpLambdaIntegration('MoviesSearchIntegration', searchLambda),
    });
    new cdk.CfnOutput(this, 'MoviesSearchApiId', { value: searchApi.apiId });
    new cdk.CfnOutput(this, 'MoviesSearchUrl', {
      value: `${searchApi.apiEndpoint}/movies/search`,
    });
  }
}
