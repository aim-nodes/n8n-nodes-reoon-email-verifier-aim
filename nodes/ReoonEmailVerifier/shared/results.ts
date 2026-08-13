import type { IDataObject } from 'n8n-workflow';

export interface NormalizedResultEntry {
	/** Chave do objeto `results`, quando a API devolve o mapa indexado por e-mail. */
	emailKey?: string;
	result: IDataObject;
}

/**
 * A documentação da Reoon descreve `results` como um array de objetos, mas o
 * exemplo real da mesma página mostra um objeto indexado pelo e-mail. Ambos os
 * formatos são aceitos aqui; nenhum campo devolvido pela API é descartado.
 */
export function normalizeResultEntries(results: unknown): NormalizedResultEntry[] {
	if (Array.isArray(results)) {
		return results
			.filter((entry): entry is IDataObject => Boolean(entry) && typeof entry === 'object')
			.map((entry) => ({ result: entry }));
	}

	if (results && typeof results === 'object') {
		return Object.entries(results as Record<string, unknown>)
			.filter((pair): pair is [string, IDataObject] => {
				const [, entry] = pair;
				return Boolean(entry) && typeof entry === 'object' && !Array.isArray(entry);
			})
			.map(([emailKey, result]) => ({ emailKey, result }));
	}

	return [];
}

/**
 * Constrói um item por e-mail preservando todos os campos originais e
 * garantindo que `email` sempre exista — quando `results` vem como mapa, a
 * própria chave é a única fonte do endereço.
 */
export function buildEmailItems(
	response: IDataObject,
	entries: NormalizedResultEntry[],
): IDataObject[] {
	const task: IDataObject = {
		task_id: response.task_id,
		name: response.name,
		status: response.status,
		count_total: response.count_total,
		count_checked: response.count_checked,
		progress_percentage: response.progress_percentage,
	};

	return entries.map((entry) => {
		const email =
			typeof entry.result.email === 'string' && entry.result.email
				? entry.result.email
				: entry.emailKey;

		return {
			...entry.result,
			...(email === undefined ? {} : { email }),
			_reoon_task: task,
		};
	});
}
