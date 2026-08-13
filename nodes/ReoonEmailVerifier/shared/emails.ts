export interface NormalizedEmailList {
	/** Quantos valores brutos foram considerados, antes de qualquer limpeza. */
	countInput: number;
	/** Lista final, na ordem da primeira ocorrência. */
	emails: string[];
	/** Quantas entradas foram descartadas por serem duplicadas. */
	countDuplicates: number;
}

/**
 * Divide um bloco de texto colado pelo usuário. Aceita quebra de linha (o caso
 * principal) e também vírgula e ponto e vírgula, que aparecem em exportações de
 * planilha.
 */
export function splitManualEmails(raw: string): string[] {
	if (!raw) return [];
	return raw.split(/[\n\r,;]+/g);
}

/**
 * Normalização deliberadamente conservadora: apenas `trim`, `lowercase` e
 * remoção de vazios. Nada de reescrever o endereço (remover pontos do Gmail,
 * cortar sufixos `+tag`, etc.), porque isso mudaria o endereço que o usuário
 * pediu para verificar.
 */
export function normalizeEmailList(rawEmails: string[]): NormalizedEmailList {
	const cleaned: string[] = [];

	for (const raw of rawEmails) {
		if (typeof raw !== 'string') continue;
		const email = raw.trim().toLowerCase();
		if (email) cleaned.push(email);
	}

	const seen = new Set<string>();
	const emails: string[] = [];
	for (const email of cleaned) {
		if (seen.has(email)) continue;
		seen.add(email);
		emails.push(email);
	}

	return {
		countInput: cleaned.length,
		emails,
		countDuplicates: cleaned.length - emails.length,
	};
}

/**
 * Lê um campo de um item do n8n aceitando notação de ponto (`contact.email`),
 * para que o usuário não precise achatar o JSON antes do node.
 */
export function getValueByPath(source: unknown, path: string): unknown {
	if (!path) return undefined;

	return path.split('.').reduce<unknown>((current, segment) => {
		if (current && typeof current === 'object' && segment in (current as object)) {
			return (current as Record<string, unknown>)[segment];
		}
		return undefined;
	}, source);
}

/**
 * Extrai o e-mail de cada item recebido. Números e outros escalares são
 * convertidos para string porque um CSV importado pode tipar a coluna de forma
 * inesperada; objetos e nulos são ignorados.
 */
export function collectEmailsFromItems(
	items: Array<{ json: unknown }>,
	fieldPath: string,
): string[] {
	const collected: string[] = [];

	for (const item of items) {
		const value = getValueByPath(item?.json, fieldPath);
		if (typeof value === 'string') {
			collected.push(value);
		} else if (typeof value === 'number' || typeof value === 'boolean') {
			collected.push(String(value));
		}
	}

	return collected;
}
