import { useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';

import { requestApi } from '@/api/authApi';
import { useAdminContentType } from '@/query/adminContentTypeQuery';
import useAsyncAction from '@/hooks/useAsyncAction';
import useHydrated from '@/hooks/useHydrated';
import PostEditor from '#content/posts/PostEditor';
import PostEditorSidebarFields from '#content/posts/PostEditorSidebarFields';
import PostMainFields from '#content/posts/PostMainFields';
import PostMediaFields from '#content/posts/PostMediaFields';
import { NewPostLanguageField } from '#content/posts/PostLanguageFields';
import PostTypeEditorFields from '#content/posts/PostTypeEditorFields';
import { emptyPostMedia } from '#content/posts/postMedia';
import SeoEditor from '#content/seo/SeoEditor';
import { localizedContentTypePath } from '#shared/contentLanguages.js';

function textFromHtml(value) {
	const element = document.createElement('div');
	element.innerHTML = value;
	return (element.textContent ?? '').replace(/\s+/gu, ' ').trim();
}

function useCreateEditorialPost(manifest) {
	const client = useQueryClient();
	return useMutation({
		mutationFn: (input) =>
			requestApi(`/api/admin/${manifest.apiSegment}`, {
				method: 'POST',
				body: JSON.stringify(input),
			}),
		onSuccess: (result) =>
			result.ok && result.body?.data?.publication === 'publish'
				? client.invalidateQueries({ queryKey: [manifest.apiSegment] })
				: undefined,
	});
}

export default function EditorialCreatePage({ canPublish, languageConfig, manifest }) {
	const mutation = useCreateEditorialPost(manifest);
	const { data: contentTypeData } = useAdminContentType(manifest.id);
	const { errors, message, run, setErrors, setMessage, submitting } = useAsyncAction();
	const [publication, setPublication] = useState('draft');
	const [title, setTitle] = useState('');
	const [slug, setSlug] = useState('');
	const [description, setDescription] = useState('');
	const [descriptionHtml, setDescriptionHtml] = useState('');
	const [excerpt, setExcerpt] = useState('');
	const [media, setMedia] = useState(emptyPostMedia);
	const [locale, setLocale] = useState(languageConfig.defaultLocale);
	const ready = useHydrated();
	const singular = manifest.labels?.en?.singular ?? manifest.id;

	async function handleSubmit(event) {
		event.preventDefault();
		const formElement = event.currentTarget;
		const form = new FormData(formElement);
		const result = await run(() =>
			mutation.mutateAsync({
				...(form.get('categoryId') ? { categoryId: Number(form.get('categoryId')) } : {}),
				description,
				descriptionHtml,
				excerpt,
				isPillar: form.get('isPillar') === 'on',
				locale,
				media,
				publication: canPublish ? publication : 'draft',
				...(canPublish && publication === 'schedule'
					? { publishAt: new Date(form.get('publishAt')).toISOString() }
					: {}),
				seo: {
					description: form.get('seoDescription'),
					focusKeyword: form.get('focusKeyword'),
					title: form.get('seoTitle'),
				},
				slug,
				tagIds: form.getAll('tagIds').map(Number),
				title,
			}),
		);

		if (!result) return;
		if (!result.ok) {
			setErrors(result.body?.errors ?? {});
			setMessage(result.body?.message ?? `Unable to create ${singular.toLowerCase()}`);
			return;
		}

		if (result.body.data.publication === 'publish') {
			globalThis.location.assign(
				localizedContentTypePath(
					{ ...languageConfig, locale: result.body.data.locale },
					manifest.id,
					result.body.data.slug,
				),
			);
			return;
		}

		setMessage(
			result.body.data.publication === 'schedule'
				? `${singular} scheduled for ${new Date(result.body.data.publishAt).toLocaleString()}`
				: `Draft created with ID ${result.body.data.id}`,
		);
		formElement.reset();
		setPublication('draft');
		setTitle('');
		setSlug('');
		setDescription('');
		setDescriptionHtml('');
		setExcerpt('');
		setMedia(emptyPostMedia);
		setLocale(languageConfig.defaultLocale);
	}

	return (
		<PostEditor
			errors={errors}
			message={message}
			onSubmit={handleSubmit}
			ready={ready}
			submitLabel={`Create ${singular.toLowerCase()}`}
			submitting={submitting}
			title={manifest.labels?.en?.add ?? `Add ${singular.toLowerCase()}`}
			sidebar={
				<>
					<NewPostLanguageField
						languageConfig={languageConfig}
						locale={locale}
						onLocaleChange={(event) => setLocale(event.target.value)}
					/>
					<PostEditorSidebarFields
						canPublish={canPublish}
						categories={contentTypeData?.categories ?? []}
						onPublicationChange={(event) => setPublication(event.target.value)}
						publication={publication}
						tags={contentTypeData?.tags ?? []}
					/>
					<PostTypeEditorFields contentType={manifest.id} placement="sidebar" />
					<PostMediaFields onChange={setMedia} value={media} />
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
				onExcerptChange={(event) => setExcerpt(event.target.value)}
				onSlugChange={(event) => setSlug(event.target.value)}
				onTitleChange={(event) => setTitle(event.target.value)}
				slug={slug}
				title={title}
			/>
			<PostTypeEditorFields contentType={manifest.id} placement="main" />
			<SeoEditor
				content={description}
				description={description}
				excerpt={excerpt}
				path={localizedContentTypePath({ ...languageConfig, locale }, manifest.id, slug || 'generated-slug')}
				title={title}
				type={manifest.id}
			/>
		</PostEditor>
	);
}
