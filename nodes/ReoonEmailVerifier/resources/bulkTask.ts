import type { IDataObject, IExecuteFunctions, INodeExecutionData } from 'n8n-workflow';
import { NodeOperationError } from 'n8n-workflow';

import {
	BULK_TIMEOUT_MS,
	ENDPOINTS,
	MAX_BULK_EMAILS,
	MAX_TASK_NAME_LENGTH,
} from '../shared/constants';
import { collectEmailsFromItems, normalizeEmailList, splitManualEmails } from '../shared/emails';
import { buildEmailItems, normalizeResultEntries } from '../shared/results';
import { reoonApiRequest } from '../shared/transport';

/**
 * POST /create-bulk-verification-task/
 *
 * Este endpoint é o único da API em que a chave vai no CORPO JSON, e não na
 * query string. Enviá-la na query aqui faz a Reoon responder
 * `HTTP 400 API key not provided.` — a injeção acontece em `reoonApiRequest`
 * via `keyLocation: 'body'` e está coberta por teste dedicado.
 *
 * A tarefa é criada uma única vez por execução do node, agregando todos os
 * itens de entrada em um só lote.
 */
export async function executeCreateBulkTask(
	context: IExecuteFunctions,
	apiKey: string,
): Promise<INodeExecutionData[]> {
	const inputItems = context.getInputData();

	const taskName = String(context.getNodeParameter('taskName', 0, '')).trim();
	if (taskName.length > MAX_TASK_NAME_LENGTH) {
		throw new NodeOperationError(
			context.getNode(),
			`Task Name has ${taskName.length} characters but the Reoon API allows at most ${MAX_TASK_NAME_LENGTH}`,
			{ description: 'Shorten the Task Name parameter.' },
		);
	}

	const emailSource = context.getNodeParameter('emailSource', 0, 'items') as 'items' | 'manual';

	let rawEmails: string[];
	if (emailSource === 'manual') {
		rawEmails = splitManualEmails(String(context.getNodeParameter('emailsManual', 0, '')));
	} else {
		const emailField = String(context.getNodeParameter('emailField', 0, 'email')).trim() || 'email';
		rawEmails = collectEmailsFromItems(inputItems, emailField);
	}

	const { countInput, emails } = normalizeEmailList(rawEmails);

	if (emails.length === 0) {
		const description =
			emailSource === 'manual'
				? 'Paste at least one email address into the Emails parameter.'
				: 'No input item contained a string value at the configured Email Field. Check the Email Field parameter.';

		throw new NodeOperationError(
			context.getNode(),
			'No email addresses were found for the bulk task',
			{ description },
		);
	}

	if (emails.length > MAX_BULK_EMAILS) {
		throw new NodeOperationError(
			context.getNode(),
			`The bulk task has ${emails.length} unique emails but the Reoon API allows at most ${MAX_BULK_EMAILS} per task`,
			{ description: 'Split the addresses across multiple bulk tasks.' },
		);
	}

	const body: IDataObject = { emails };
	if (taskName) body.name = taskName;

	const response = await reoonApiRequest(context, apiKey, {
		method: 'POST',
		endpoint: ENDPOINTS.createBulkTask,
		body,
		keyLocation: 'body',
		timeout: BULK_TIMEOUT_MS,
	});

	if (response.status !== undefined && response.status !== 'success') {
		throw new NodeOperationError(
			context.getNode(),
			`The Reoon API reported status "${String(response.status)}" while creating the bulk task`,
			{ description: 'The task was not created. Check the Reoon account status and quota.' },
		);
	}

	// Sem task_id não há como buscar o resultado depois, então tratar como falha
	// é preferível a devolver um item que quebra o passo seguinte do workflow.
	const taskId = response.task_id;
	if (taskId === undefined || taskId === null || String(taskId).trim() === '') {
		throw new NodeOperationError(
			context.getNode(),
			'The Reoon API accepted the bulk task but did not return a task_id',
			{
				description:
					'Without a task_id the result cannot be retrieved. Retry, and check the Reoon dashboard for the task.',
			},
		);
	}

	return [
		{
			json: {
				...response,
				count_input: countInput,
				count_unique: emails.length,
				count_sent: emails.length,
			},
			pairedItem: { item: 0 },
		},
	];
}

/**
 * GET /get-result-bulk-verification-task/?key=...&task_id=...
 *
 * A API usa `task_id` com underscore no contrato formal; um exemplo em Python
 * da mesma página de documentação mostra `task-id` com hífen. Este node segue o
 * contrato formal.
 *
 * Não há polling aqui de propósito: enquanto o status for `waiting` ou
 * `running` o node apenas devolve o estado, e o laço de espera fica no workflow
 * (Wait → Get Bulk Result → IF).
 */
export async function executeGetBulkResult(
	context: IExecuteFunctions,
	apiKey: string,
	itemIndex: number,
): Promise<INodeExecutionData[]> {
	const taskId = String(context.getNodeParameter('taskId', itemIndex, '')).trim();
	const outputMode = context.getNodeParameter('bulkOutput', itemIndex, 'full') as 'full' | 'items';

	if (!taskId) {
		throw new NodeOperationError(context.getNode(), 'The Task ID parameter is empty', {
			itemIndex,
			description: 'Use the task_id returned by the Create Bulk Task operation.',
		});
	}

	const response = await reoonApiRequest(context, apiKey, {
		method: 'GET',
		endpoint: ENDPOINTS.getBulkResult,
		qs: { task_id: taskId },
		keyLocation: 'query',
		timeout: BULK_TIMEOUT_MS,
		itemIndex,
	});

	if (outputMode === 'items' && response.status === 'completed') {
		const entries = normalizeResultEntries(response.results);
		if (entries.length > 0) {
			return buildEmailItems(response, entries).map((json) => ({
				json,
				pairedItem: { item: itemIndex },
			}));
		}
	}

	return [{ json: response, pairedItem: { item: itemIndex } }];
}
