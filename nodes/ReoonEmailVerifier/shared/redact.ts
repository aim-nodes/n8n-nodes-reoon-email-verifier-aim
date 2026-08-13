export const REDACTED = '[REDACTED]';

/**
 * Remove a API Key de qualquer texto que possa chegar ao usuário: mensagens de
 * erro, URLs ecoadas pela biblioteca HTTP e corpos de resposta.
 *
 * São três camadas, porque nenhuma sozinha cobre todos os casos:
 *  1. a chave literal, quando conhecida (pega qualquer formato de eco);
 *  2. `key=` em query string;
 *  3. `"key": "..."` em JSON serializado.
 */
export function redactSecrets(text: string, apiKey?: string): string {
	let output = text;

	if (apiKey && apiKey.length >= 4) {
		output = output.split(apiKey).join(REDACTED);
	}

	output = output.replace(/([?&]key=)[^&\s"']+/gi, `$1${REDACTED}`);
	output = output.replace(/("key"\s*:\s*")[^"]*(")/gi, `$1${REDACTED}$2`);
	output = output.replace(/('key'\s*:\s*')[^']*(')/gi, `$1${REDACTED}$2`);

	return output;
}

/**
 * Percorre uma estrutura arbitrária aplicando a redação em todas as strings e
 * mascarando qualquer propriedade chamada `key`. Usado antes de qualquer dado
 * derivado de erro ser anexado à saída do node.
 */
export function redactDeep(value: unknown, apiKey?: string, depth = 0): unknown {
	if (depth > 8) return undefined;

	if (typeof value === 'string') {
		return redactSecrets(value, apiKey);
	}

	if (Array.isArray(value)) {
		return value.map((entry) => redactDeep(entry, apiKey, depth + 1));
	}

	if (value && typeof value === 'object') {
		const result: Record<string, unknown> = {};
		for (const [propertyName, propertyValue] of Object.entries(
			value as Record<string, unknown>,
		)) {
			result[propertyName] =
				propertyName.toLowerCase() === 'key'
					? REDACTED
					: redactDeep(propertyValue, apiKey, depth + 1);
		}
		return result;
	}

	return value;
}
