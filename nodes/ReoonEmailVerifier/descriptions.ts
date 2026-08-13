import type { INodeProperties } from 'n8n-workflow';

import { DEFAULT_TIMEOUT_MS, MAX_BULK_EMAILS, MAX_TASK_NAME_LENGTH } from './shared/constants';

export const nodeProperties: INodeProperties[] = [
	{
		displayName: 'Resource',
		name: 'resource',
		type: 'options',
		noDataExpression: true,
		options: [
			{ name: 'Account', value: 'account' },
			{ name: 'Bulk Task', value: 'bulkTask' },
			{ name: 'Email', value: 'email' },
		],
		default: 'email',
	},

	// ---------------------------------------------------------------- Operations
	{
		displayName: 'Operation',
		name: 'operation',
		type: 'options',
		noDataExpression: true,
		displayOptions: { show: { resource: ['account'] } },
		options: [
			{
				name: 'Check Account Balance',
				value: 'checkBalance',
				action: 'Check account balance',
				description: 'Get the remaining daily and instant credits of the Reoon account',
			},
		],
		default: 'checkBalance',
	},
	{
		displayName: 'Operation',
		name: 'operation',
		type: 'options',
		noDataExpression: true,
		displayOptions: { show: { resource: ['email'] } },
		options: [
			{
				name: 'Verify Single Email',
				value: 'verify',
				action: 'Verify a single email',
				description: 'Verify one email address using Quick or Power mode',
			},
		],
		default: 'verify',
	},
	{
		displayName: 'Operation',
		name: 'operation',
		type: 'options',
		noDataExpression: true,
		displayOptions: { show: { resource: ['bulkTask'] } },
		options: [
			{
				name: 'Create Bulk Task',
				value: 'create',
				action: 'Create a bulk task',
				description: 'Submit up to 50,000 email addresses for asynchronous verification',
			},
			{
				name: 'Get Bulk Result',
				value: 'get',
				action: 'Get a bulk result',
				description: 'Get the progress or the finished results of a bulk task',
			},
		],
		default: 'create',
	},

	// ------------------------------------------------------- Email: verify single
	{
		displayName: 'Email',
		name: 'email',
		type: 'string',
		required: true,
		default: '',
		placeholder: 'name@example.com',
		description: 'The email address to verify',
		displayOptions: { show: { resource: ['email'], operation: ['verify'] } },
	},
	{
		displayName: 'Verification Mode',
		name: 'mode',
		type: 'options',
		options: [
			{
				name: 'Power',
				value: 'power',
				description:
					'Deep verification with SMTP, catch-all, disabled and inbox-full signals. Can take from a few seconds to over a minute.',
			},
			{
				name: 'Quick',
				value: 'quick',
				description:
					'Fast checks on syntax, domain, MX, disposable and role address. Does not confirm that the individual mailbox exists.',
			},
		],
		default: 'power',
		description: 'How deeply the address should be verified',
		displayOptions: { show: { resource: ['email'], operation: ['verify'] } },
	},
	{
		displayName: 'Request Timeout',
		name: 'requestTimeout',
		type: 'number',
		default: DEFAULT_TIMEOUT_MS,
		typeOptions: { minValue: 1000, maxValue: 300000 },
		description:
			'Timeout in milliseconds. Power mode can take more than a minute depending on the destination mail server.',
		displayOptions: { show: { resource: ['email'], operation: ['verify'] } },
	},

	// ------------------------------------------------------ Bulk Task: create
	{
		displayName: 'Task Name',
		name: 'taskName',
		type: 'string',
		default: 'n8n Bulk Task',
		description: `Optional name shown in the Reoon dashboard. The API allows at most ${MAX_TASK_NAME_LENGTH} characters.`,
		displayOptions: { show: { resource: ['bulkTask'], operation: ['create'] } },
	},
	{
		displayName: 'Email Source',
		name: 'emailSource',
		type: 'options',
		options: [
			{
				name: 'Input Items',
				value: 'items',
				description: 'Read one email from every item received by this node',
			},
			{
				name: 'Manual List',
				value: 'manual',
				description: 'Paste the addresses directly into the node',
			},
		],
		default: 'items',
		description: 'Where the node should read the email addresses from',
		displayOptions: { show: { resource: ['bulkTask'], operation: ['create'] } },
	},
	{
		displayName: 'Email Field',
		name: 'emailField',
		type: 'string',
		default: 'email',
		placeholder: 'email',
		description:
			'Name of the field holding the email in each input item. Dot notation is supported, for example contact.email.',
		displayOptions: {
			show: { resource: ['bulkTask'], operation: ['create'], emailSource: ['items'] },
		},
	},
	{
		displayName: 'Emails',
		name: 'emailsManual',
		type: 'string',
		typeOptions: { rows: 8 },
		default: '',
		placeholder: 'one@example.com\ntwo@example.com',
		description: `One address per line. Commas and semicolons also work. Up to ${MAX_BULK_EMAILS} unique addresses per task.`,
		displayOptions: {
			show: { resource: ['bulkTask'], operation: ['create'], emailSource: ['manual'] },
		},
	},

	// --------------------------------------------------------- Bulk Task: get
	{
		displayName: 'Task ID',
		name: 'taskId',
		type: 'string',
		required: true,
		default: '',
		description: 'The task_id returned by the Create Bulk Task operation',
		displayOptions: { show: { resource: ['bulkTask'], operation: ['get'] } },
	},
	{
		displayName: 'Output Mode',
		name: 'bulkOutput',
		type: 'options',
		options: [
			{
				name: 'Full Task Response',
				value: 'full',
				description:
					'Return the whole API response as a single item. Use this while polling, so the status field stays reachable.',
			},
			{
				name: 'One Item per Email',
				value: 'items',
				description:
					'Once the task is completed, split the results into one item per verified address. Before completion the full response is returned instead.',
			},
		],
		default: 'full',
		description: 'How the bulk task response should be returned',
		displayOptions: { show: { resource: ['bulkTask'], operation: ['get'] } },
	},
];
