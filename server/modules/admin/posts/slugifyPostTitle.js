export default function slugifyPostTitle(title) {
	return String(title ?? '')
		.normalize('NFD')
		.replace(/\p{Mark}+/gu, '')
		.toLowerCase()
		.replace(/[^a-z0-9]+/gu, '-')
		.replace(/^-+|-+$/gu, '')
		.slice(0, 200)
		.replace(/-+$/gu, '');
}
