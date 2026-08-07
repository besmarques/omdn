import { useState } from 'react';
import { useNavigate } from 'react-router';

import PostEditor from '../content/posts/PostEditor';
import PostEditorSidebarFields from '../content/posts/PostEditorSidebarFields';
import PostMainFields from '../content/posts/PostMainFields';
import PostMediaFields from '../content/posts/PostMediaFields';
import { PostTranslationsField } from '../content/posts/PostLanguageFields';
import PostTypeEditorFields from '../content/posts/PostTypeEditorFields';
import SeoEditor from '../content/seo/SeoEditor';
import { localizedContentTypePath } from '#shared/contentLanguages.js';
import {
	useAdminContentType,
	useAdminPost,
	useTransitionAdminPost,
	useUpdateAdminPost,
} from '../query/adminContentTypeQuery';
import { useCurrentAccount } from '../query/currentAccountQuery';

function linesFromIngredients(items = []) {
	return items
		.map((item) =>
			[item.quantity, item.unit, item.name]
				.filter(Boolean)
				.join(' | '),
		)
		.join('\n');
}

function parseIngredients(value) {
	return value
		.split('\n')
		.map((line) => line.trim())
		.filter(Boolean)
		.map((line, index) => {
			const [quantity, unit, ...name] = line
				.split('|')
				.map((part) => part.trim());

			return {
				id: `ingredient-${index + 1}`,
				name: name.join(' | '),
				...(quantity ? { quantity } : {}),
				...(unit ? { unit } : {}),
			};
		});
}

function parseInstructions(value) {
	return value
		.split('\n')
		.map((line) => line.trim())
		.filter(Boolean)
		.map((text, index) => ({
			id: `step-${index + 1}`,
			text,
		}));
}

function textFromHtml(value) {
	const element = document.createElement('div');

	element.innerHTML = value;

	return (element.textContent ?? '')
		.replace(/\s+/gu, ' ')
		.trim();
}

function canPublishPost(account, post) {
	return (
		account.permissions.includes('posts.publish_all') ||
		(account.permissions.includes('posts.publish_own') &&
			Number(account.user.id) === Number(post.owner_user_id))
	);
}

function LoadedEditor({
	account,
	contentType,
	post,
	taxonomies,
}) {
	const navigate = useNavigate();
	const mutation = useUpdateAdminPost(contentType, post.id);
	const transitionMutation = useTransitionAdminPost(contentType);
	const canPublish = canPublishPost(account, post);
	const source = post.source;

	const [title, setTitle] = useState(source.title);
	const [slug, setSlug] = useState(post.slug);
	const [descriptionHtml, setDescriptionHtml] = useState(
		source.descriptionHtml || `<p>${source.description}</p>`,
	);
	const [description, setDescription] = useState(
		source.description,
	);
	const [excerpt, setExcerpt] = useState(post.excerpt || '');
	const [message, setMessage] = useState('');
	const [media, setMedia] = useState(post.media);
	const [publication, setPublication] = useState('save');

	const [ingredients, setIngredients] = useState(
		contentType === 'recipe'
			? linesFromIngredients(source.ingredients)
			: '',
	);

	const [instructions, setInstructions] = useState(
		contentType === 'recipe'
			? source.instructions
					.map(({ text }) => text)
					.join('\n')
			: '',
	);

	const typeFieldProps =
		contentType === 'recipe'
			? {
					ingredients,
					instructions,
					onIngredientsChange: (event) =>
						setIngredients(event.target.value),
					onInstructionsChange: (event) =>
						setInstructions(event.target.value),
					values: source,
				}
			: {};

	async function submit(event) {
		event.preventDefault();

		const form = new FormData(event.currentTarget);

		const common = {
			categoryId: form.get('categoryId')
				? Number(form.get('categoryId'))
				: undefined,
			description,
			descriptionHtml,
			excerpt,
			expectedLockVersion: post.lock_version,
			isPillar: form.get('isPillar') === 'on',
			media,
			publication: 'draft',
			seo: {
				description: form.get('seoDescription'),
				focusKeyword: form.get('focusKeyword'),
				title: form.get('seoTitle'),
			},
			slug,
			tagIds: form.getAll('tagIds').map(Number),
			title,
		};

		const payload =
			contentType === 'recipe'
				? {
						...common,
						cookMinutes: Number(
							form.get('cookMinutes'),
						),
						difficulty: form.get('difficulty'),
						ingredients:
							parseIngredients(ingredients),
						instructions:
							parseInstructions(instructions),
						prepMinutes: Number(
							form.get('prepMinutes'),
						),
						yield: {
							quantity: Number(
								form.get('yieldQuantity'),
							),
							unit: form.get('yieldUnit'),
						},
					}
				: common;

		const result = await mutation.mutateAsync(payload);

		if (!result.ok) {
			setMessage(result.body?.message ?? 'Unable to update post');
			return;
		}

		if (publication !== 'save') {
			const publishAt = form.get('publishAt');
			const transitionResult = await transitionMutation.mutateAsync({
				action: publication,
				id: post.id,
				input: {
					expectedLockVersion: result.body.data.lockVersion,
					...(publication === 'schedule' && publishAt
						? { publishAt: new Date(publishAt).toISOString() }
						: {}),
				},
			});

			if (!transitionResult.ok) {
				setMessage(transitionResult.body?.message ?? 'Post saved, but publication status could not be changed');
				return;
			}
		}

		navigate(`/admin/${contentType}s`);
	}

	return (
		<PostEditor
			errors={{}}
			message={message}
			onSubmit={submit}
			submitLabel={`Update ${contentType}`}
			submitting={mutation.isPending || transitionMutation.isPending}
			title={`Edit ${contentType}`}
			sidebar={
				<>
					<PostTranslationsField contentType={contentType} post={post} />

					<PostEditorSidebarFields
						canPublish={canPublish}
						categories={taxonomies.categories}
						editStatus={post.status}
						onPublicationChange={(event) => setPublication(event.target.value)}
						publication={publication}
						selectedCategoryId={
							post.primary_category_id
						}
						selectedTagIds={post.tag_ids}
						tags={taxonomies.tags}
					/>

					<PostTypeEditorFields
						componentProps={typeFieldProps}
						contentType={contentType}
						placement="sidebar"
					/>

					<PostMediaFields
						onChange={setMedia}
						value={media}
					/>
				</>
			}
		>
			<PostMainFields
				description={description}
				descriptionHtml={descriptionHtml}
				excerpt={excerpt}
				onDescriptionHtmlChange={(value) => {
					setDescriptionHtml(value);
					setDescription(textFromHtml(value));
				}}
				onExcerptChange={(event) =>
					setExcerpt(event.target.value)
				}
				onSlugChange={(event) =>
					setSlug(event.target.value)
				}
				onTitleChange={(event) =>
					setTitle(event.target.value)
				}
				slug={slug}
				title={title}
			/>

			<PostTypeEditorFields
				componentProps={typeFieldProps}
				contentType={contentType}
				placement="main"
			/>

			<SeoEditor
				content={
					contentType === 'recipe'
						? `${ingredients}\n${instructions}`
						: description
				}
				description={description}
				excerpt={excerpt}
				focusKeyword={post.focus_keyword}
				isPillar={post.is_pillar_content}
				path={localizedContentTypePath(
					{
						...(post.languageConfig ?? { languages: [] }),
						defaultLocale: post.languageConfig?.defaultLocale ?? post.locale,
						locale: post.locale,
					},
					contentType,
					slug,
				)}
				seoDescription={post.seo_description}
				seoTitle={post.seo_title}
				title={title}
				type={contentType}
			/>
		</PostEditor>
	);
}

export default function AdminPostEditPage({
	contentType,
	id,
}) {
	const post = useAdminPost(contentType, id);
	const taxonomies = useAdminContentType(contentType);
	const account = useCurrentAccount();

	if (post.isPending || taxonomies.isPending || account.isPending) {
		return (
			<main className="p-6">
				<p>Loading editor…</p>
			</main>
		);
	}

	if (post.error || taxonomies.error || account.error) {
		return (
			<main className="p-6">
				<p role="alert">
					{post.error?.message ||
						taxonomies.error?.message ||
						account.error?.message}
				</p>
			</main>
		);
	}

	return (
		<LoadedEditor
			key={`${contentType}-${id}-${post.data.lock_version}`}
			account={account.data}
			contentType={contentType}
			post={post.data}
			taxonomies={taxonomies.data}
		/>
	);
}
