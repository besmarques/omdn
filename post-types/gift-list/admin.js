import { Gift } from 'lucide-react';

import GiftListCreatePage from './admin/CreatePage.jsx';
import manifest from './manifest.js';
import * as editorialEditor from '#post-types/shared/editorial/admin/editorAdapter.js';

export default Object.freeze({
	admin: Object.freeze({
		CreatePage: GiftListCreatePage,
		MainFields: null,
		SidebarFields: null,
		editor: editorialEditor,
		icon: Gift,
	}),
	manifest,
});
