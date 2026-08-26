export function createEditorState() {
	return null;
}

export function editorFieldProps({ source }) {
	return { values: source };
}

export function buildEditPayload({ common }) {
	return common;
}

export function seoContent({ description }) {
	return description;
}
