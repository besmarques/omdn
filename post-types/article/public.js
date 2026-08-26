import manifest from './manifest.js';
import { createArticleStructuredData } from './schema.js';
import Archive from './templates/Archive.jsx';
import Single from './templates/Single.jsx';

export default Object.freeze({
	manifest,
	public: Object.freeze({
		Archive,
		Single,
		structuredData: createArticleStructuredData,
	}),
});
