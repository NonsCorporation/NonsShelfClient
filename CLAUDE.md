## The project

- The backend is `../someshelf-server`; it owns accounts and sign-in. There is no "nons" service any more: don't add calls to one.
- `/legal/delete-account` and the privacy policy state what deleting an account removes. Keep them true to the server's `account` module.
- Don't run `npm run build` while `npm run dev` is running: dynamic pages then 404 until `.next/dev` is removed.

## Git

Do not commit or push unless asked. If asked, follow the rules:

- Don't append "coauthored by" line
- Commit as the repo owner, not as Claude: author and committer must be `Timur Cravtov <timurcravtov04@gmail.com>`. Before committing, set it in the repo (`git config user.name "Timur Cravtov"`, `git config user.email "timurcravtov04@gmail.com"`), and never leave `Claude <noreply@anthropic.com>` as the identity.
- No Claude attribution anywhere in commits: no "Co-Authored-By", no "Generated with Claude Code", no session links.
- Follow the converntion: `feat/fix/docs/chore(module): description`

## Deploy

On each push to main the website is automatically redeployed, so don't mention the need to do that. 