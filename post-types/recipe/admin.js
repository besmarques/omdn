import { BookOpen } from 'lucide-react';

import RecipeCreatePage from './admin/CreatePage.jsx';
import RecipeFields from './admin/RecipeFields.jsx';
import * as recipeEditor from './admin/editorAdapter.js';
import manifest from './manifest.js';

export default Object.freeze({
	admin: Object.freeze({
		CreatePage: RecipeCreatePage,
		MainFields: RecipeFields,
		SidebarFields: null,
		editor: recipeEditor,
		icon: BookOpen,
	}),
	manifest,
});
