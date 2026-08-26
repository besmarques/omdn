import { Film } from 'lucide-react';

import LeisureCreatePage from './admin/CreatePage.jsx';
import manifest from './manifest.js';
import * as editorialEditor from '#post-types/shared/editorial/admin/editorAdapter.js';

export default Object.freeze({
	admin: Object.freeze({
		CreatePage: LeisureCreatePage,
		MainFields: null,
		SidebarFields: null,
		editor: editorialEditor,
		icon: Film,
	}),
	manifest,
});
