# Google sign-in and joining by email domain

A self-hosted server signs people in with Google once it has an OAuth client of its own. Nothing
here calls a hosted service: the browser goes to Google and back to your server.

## 1. Create the OAuth client

In the [Google Cloud console](https://console.cloud.google.com/), in a project of your own:

1. **Google Auth Platform > Branding** (the OAuth consent screen): give the app a name and a support
   email. Under **Audience**, pick **Internal** if everyone signs in with your company's Google
   Workspace, or **External** otherwise; while an External app is in *Testing*, add the people who
   may sign in as test users, or publish it.
2. **Data access:** the `openid`, `.../auth/userinfo.email`, and `.../auth/userinfo.profile` scopes,
   which need no review.
3. **Clients > Create client**, of type **Web application**:
   - **Authorized JavaScript origins:** the server's public URL.
   - **Authorized redirect URIs:** `<public_url>/api/auth/callback/google`.

| Server                              | JavaScript origin           | Redirect URI                                          |
| ----------------------------------- | --------------------------- | ----------------------------------------------------- |
| Local development (`dev.ts`)        | `http://localhost:8787`     | `http://localhost:8787/api/auth/callback/google`      |
| A real domain, such as `design.example.com` | `https://design.example.com` | `https://design.example.com/api/auth/callback/google` |

One client may list both. The URI must match the server's `public_url` exactly: scheme, host, port,
and no trailing slash. Copy the **Client ID** and **Client secret** when Google shows them.

The browser goes to Google and back to the server with a `state` the server issued and a PKCE code
challenge (S256); the server exchanges the code with the client secret. Nothing passes through
the editor app: a desktop or web editor signs in through the server's own sign-in page, so its
device sign-in works the same after Google.

## 2. Give the server the client

| Variable               | What it is                                |
| ---------------------- | ----------------------------------------- |
| `GOOGLE_CLIENT_ID`     | The client ID, such as `123….apps.googleusercontent.com` |
| `GOOGLE_CLIENT_SECRET` | The client secret                         |

With a TOML config, add the table (the secret is read from `GOOGLE_CLIENT_SECRET`):

```toml
[authentication.providers.google]
client_id = { from_env = "GOOGLE_CLIENT_ID" }
```

The bundled `deploy/forevector` config turns Google on by itself once `GOOGLE_CLIENT_ID` is set.
Restart the server; the sign-in and sign-up pages then offer **Continue with Google**. Without a
client ID and secret they offer only email and password.

For the local development server (`bun packages/cloud/deploy/forevector/dev.ts up`), either export
`GOOGLE_CLIENT_ID` and `GOOGLE_CLIENT_SECRET` before starting it, or put them in
`packages/cloud/deploy/generated/forevector-dev.google.json`, which git ignores:

```json
{ "GOOGLE_CLIENT_ID": "123….apps.googleusercontent.com", "GOOGLE_CLIENT_SECRET": "…" }
```

Never commit either value.

### Existing accounts

Someone who already has an account with the same email address, made with a password, signs in
with Google to that same account: Google's addresses are verified, so the server links the two.
They can unlink either way in once both work (**Account > Sign-in methods**).

## 3. Let a company's people join on their own

A workspace administrator opens **Workspace settings > Sign-in** and adds the email domains the
workspace owns, such as `example.com`, and picks the role newcomers get (viewer by default).
Someone who signs in with Google with a **verified** address at one of those domains joins the
workspace at that role. People already in it keep their role.

- One domain belongs to one workspace on a server.
- Every join is in the workspace's audit log as `member.joined`, with the domain and provider.
- Only Google joins by domain today. The server keeps a list of such providers
  (`DOMAIN_JOIN_PROVIDERS` in `src/server/teams/sign-in.ts`); an OIDC or SAML provider joins it
  once the server signs in with one.
