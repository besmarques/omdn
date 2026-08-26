import { Files } from 'lucide-react';

import ArticleCreatePage from './admin/CreatePage.jsx';
import * as articleEditor from './admin/editorAdapter.js';
import manifest from './manifest.js';

export default Object.freeze({
	admin: Object.freeze({
		CreatePage: ArticleCreatePage,
		MainFields: null,
		SidebarFields: null,
		editor: articleEditor,
		icon: Files,
	}),
	manifest,
});
