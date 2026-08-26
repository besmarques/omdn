# OMDN post types

Post types are the only modular feature boundary in OMDN. The content core owns the lifecycle shared by every post: revisions, publishing, scheduling, slugs, translations, SEO metadata, media, taxonomies, permissions and generic public/admin routing.

A post type owns only the behavior and presentation that is unique to that type.

## Structure

A first-party post type can contain:

```text
post-types/<type>/
├── manifest.js
├── admin.js
├── public.js
├── schema.js
├── admin/
├── api/             # optional
├── queries/         # optional
├── server/
├── templates/       # optional
└── database/        # optional seeds or type-specific database work
```

`manifest.js` is the portable definition used by shared/server code. `admin.js` registers editor/navigation behavior. `public.js` registers public templates and structured data. `server/index.js` registers validation, creation and public persistence behavior.

Keeping the admin and public registries separate prevents public routes from importing editor components and avoids circular client-module dependencies.

## Public template fallback

Public templates are optional. The resolver uses the post type template when it is registered and otherwise falls back to the content-core template:

```text
post type Archive -> DefaultPostArchive
post type Single  -> DefaultPostSingle
post type Card    -> DefaultPostCard
```

A custom archive can still use the resolved Card component, so a post type can customize only its cards without rebuilding archive pagination/layout.

A minimal editorial post type therefore needs no custom public templates to be usable.

## Enabling post types

`post-types.config.js` is the platform composition point. Only post types listed there are enabled. Enabled types are used to build admin navigation, public routes, admin/API controllers, language route settings and runtime content-type registration.

Disabling a post type does not delete its existing content. The runtime registry marks it disabled so its public/admin routes stop being exposed.

## Shared editorial post types

Post types that currently need only the common title/description/excerpt/media/taxonomy/SEO fields can reuse `post-types/shared/editorial/`. Event, leisure, travel and gift-list start with this contract and can add their own schema, fields and templates later without changing the content core.

## Core rule

Core content code must not branch on concrete IDs such as `recipe`, `article`, `event` or `travel`. Type-specific fields, schemas, create flows, structured data and presentation belong inside the post type folder.
