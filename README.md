# Soakaly API

Backend of Soakaly, a recipe notebook where an AI writes the recipe from a link or a file.

## Stack

- Node.js 22, TypeScript, Express 5
- PostgreSQL with plain SQL migrations
- OpenAPI 3.1 specification in `openapi.yml`
- Vitest and Supertest for tests

## Getting started

1. Install dependencies with `npm install`.
2. Create a PostgreSQL database and copy `.env.example` to `.env`, then fill in the values.
3. Apply the migrations with `npm run migrate`.
4. Start the API with `npm run dev`. It listens on the port defined by `PORT` (3000 by default).

## Scripts

| Script | Purpose |
| --- | --- |
| `npm run dev` | Start the API with automatic reload |
| `npm run build` | Compile TypeScript to `dist` |
| `npm start` | Run the compiled API |
| `npm run migrate` | Apply pending SQL migrations from `migrations` |
| `npm run typecheck` | Type-check sources and tests |
| `npm test` | Run the unit tests |

## Environment variables

| Variable | Description | Default |
| --- | --- | --- |
| `PORT` | HTTP port | `3000` |
| `DB_HOST`, `DB_PORT` | PostgreSQL address | `localhost`, `5432` |
| `DB_NAME`, `DB_USER`, `DB_PASSWORD` | PostgreSQL credentials | required |
| `DB_SSL` | `true` to connect over TLS with a verified certificate, needed by hosted databases such as Neon | `false` |
| `JWT_TOKEN` | Secret used to sign access tokens (32 characters minimum) | required |
| `JWT_EXPIRES_IN` | Lifetime of access tokens | `30d` |
| `CORS_ORIGIN` | Comma separated list of allowed web origins | `http://localhost:5173` |
| `APP_URL` | Public url of the web app, used to build share links | `http://localhost:5173` |
| `PUBLIC_API_URL` | Public url of this API, used to build media urls | `http://localhost:3000` |
| `UPLOADS_DIR` | Folder where uploaded images are stored | `uploads` |
| `MAX_IMAGE_MB`, `MAX_AI_FILE_MB` | Upload size limits | `5`, `30` |
| `GOOGLE_CLIENT_ID`, `APPLE_CLIENT_ID` | Client ids used to verify sign-in tokens. Each one is optional: a provider without its id answers `503` and the rest of the API runs normally | empty |
| `AI_PROVIDER`, `AI_API_KEY`, `AI_MODEL` | AI provider (`anthropic` or `openai`), key and model. All are optional: without a key the draft route answers `503` and the rest of the API runs normally | `anthropic`, empty, provider default |
| `TRANSCRIPTION_API_KEY`, `TRANSCRIPTION_MODEL` | Optional speech to text (OpenAI `/v1/audio/transcriptions`) used to read the sound of uploaded videos. With `AI_PROVIDER=openai` the `AI_API_KEY` is used when this key is empty, so one OpenAI key is enough. Without a key the sound is ignored and nothing else changes | empty, `whisper-1` |
| `FFMPEG_PATH` | ffmpeg binary used to take pictures and sound from uploaded videos | `ffmpeg` |

## API documentation

The OpenAPI specification is `openapi.yml`. When the API runs, it is served as a raw file at `/openapi.yml` and as an interactive page at `/docs`.

## API rules

- Routes are served under `/api/v1`. Errors always look like `{ "error": { "code", "message", "details" } }`. Lists answer `{ "data": [], "pagination": {} }`.
- Authenticated routes expect `Authorization: Bearer <token>`. The token comes from the Google or Apple sign in routes. When the account does not exist yet, the sign in answers `registration_required` and the account is created with the register route.
- Using the app without an account is a client feature: recipes stay on the device. The AI draft route can be called anonymously with a stricter rate limit. Everything social (follow, share, search of people) needs an account.
- Recipes are private by default. A recipe is readable by its owner, by the users it was shared with, by anyone holding its share link, and by everyone when it is public. Anyone else receives a `404`, never a `403`, so private recipes cannot be detected.
- Usernames are lowercase, unique, and made of letters, digits, underscore and dot (3 to 20 characters). First name, last name and birth date are only returned to their owner.
- The AI never saves anything. It returns a draft that the person edits before saving.
- The AI reads web pages (structured recipe data first, then the readable text), YouTube videos (title, description and captions, the automatic ones included), images, text files and videos. A video is analyzed through up to eight pictures taken along its length, so ffmpeg must be installed on the server; its sound (up to 20 minutes) is also written down when `TRANSCRIPTION_API_KEY` is set, and a video without sound or a failing speech service only means that the pictures are read alone. Without `AI_API_KEY` the draft route answers `503`.
- Links are fetched through a client that only reaches public hosts on ports 80 and 443, checks every redirect and every resolved address, and limits time and size, so the API cannot be used to reach internal services.

## Project structure

```
migrations/            SQL migrations applied in file name order
src/config/            Environment loading and validation
src/db/                Connection pool, migration runner and database errors
src/shared/auth/       Access and registration tokens, authentication middleware
src/shared/storage/    Image storage on disk and image upload validation
src/shared/            Errors, middleware and pagination helpers
src/modules/users/     User repository, schemas and mapping shared by the modules
src/modules/auth/      Google and Apple sign in, registration, username availability
src/modules/account/   Private account data, avatar and account deletion
src/modules/categories/ The fixed list of recipe categories
src/modules/recipes/   Recipe library: repository, query builder, service and routes
src/modules/follows/   Follow relations and follower lists
src/modules/profiles/  Public profiles, follow routes and the recipes shown on a profile
src/modules/sharing/   External share links, sharing with users and the shared with me list
src/modules/search/    Search of users and of public recipes
src/modules/ai/        AI recipe drafts: providers, source readers, safe http client and video frames
src/docs/              Swagger UI router
src/app.ts             Express application factory
src/container.ts       Wiring of modules and dependencies
tests/                 Unit tests, with an in-memory PostgreSQL (PGlite) for database tests
```

## Features

- Project foundation: configuration, database connection, migrations, error handling and API docs.
- Complete API specification in `openapi.yml`, checked by a test for references, operation ids and path parameters.
- Authentication: Google and Apple sign in with identity token verification, registration with a unique username, and 30 day access tokens. The auth routes are limited to 30 requests per 15 minutes per address.
- Recipes: create, read, replace and delete recipes with a fixed list of categories (drinks, pastry, viennoiserie, meal, starter, dessert, bread, sauce, snack, other), ingredients and steps, optional notes for tips (up to 2000 characters), a result picture, private or public visibility, filtering of the library by category, visibility and text, and a copy action that duplicates a readable recipe, picture included, into the library of the caller.
- Profiles and follows: public profile with follower, following and recipe counts, follow and unfollow, follower and following lists that tell which people the caller follows, and the recipe grid of a profile (public recipes for visitors, every recipe for the owner).
- Sharing: an external share link per recipe (24 character random token, revocable, opened without an account), sharing a recipe with one or several users by username, a list of recipes shared with the caller, and a copy action for recipients. A recipient can read and copy a recipe but never change it.
- Search: people by username or profile name (exact match first, then prefix, then contains) and public recipes by title or ingredient with a category filter. Private fields such as first and last name are never searched. Limited to 60 requests per minute per address.
- Account: private profile fields, profile photo upload (JPEG, PNG, WebP or GIF, checked by file signature), username change and account deletion that also removes the stored images.
- AI recipe drafts: a recipe written from a web link, a YouTube link, a pasted text, an image, a text file or a video, returned as a draft for the person to review. Open to anonymous callers (10 per hour per address) with a higher limit for signed in users (40 per hour). The caller can send a language, `en` or `fr`, and the recipe is then written in it whatever the language of the source; without it the language of the source is kept. The prompt is written in `src/modules/ai/recipe_prompt.ts`: units stay as the source gives them, only the main recipe of a source is written, several pictures are read as parts of one recipe, and tips found in the source go to the optional `notes`.

## Using Neon

From the Neon connection string `postgresql://USER:PASSWORD@HOST/DATABASE?sslmode=require`, set `DB_HOST` to the host (the pooled one is fine), `DB_PORT=5432`, `DB_NAME` to the database, `DB_USER` and `DB_PASSWORD` to the role credentials, and `DB_SSL=true`. Then run `npm run migrate`.

## Deploying on a host without a `.env` file

`npm start` and `npm run migrate` read `.env` only when the file exists, so a host such as Render can provide every variable from its own environment settings and no file is needed. Set the variables of the table above in the host, use `npm install && npm run build` as the build command and `npm start` as the start command, and run `npm run migrate` once against the database. Node 22.9 or newer is required.
