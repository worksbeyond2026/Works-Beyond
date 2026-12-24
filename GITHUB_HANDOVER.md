# GitHub handover: Works Beyond website

How the Works Beyond website code moved from a personal GitHub repository to the company's own
repository, and how updates are pushed from now on. The company owns the repository permanently;
developers push to it as collaborators.

---

## The setup

| Remote | Repository | Role |
| --- | --- | --- |
| `origin` | https://github.com/worksbeyond2026/Works-Beyond.git | **Company repository. Main push destination.** |
| `backup` | https://github.com/SIVAGORAM/worksbeyondwebsite.git | Personal copy, kept as an optional backup. |

```text
Laptop (D:\Projects\Works Beyond\website)
     │
     ├── origin ────────→ worksbeyond2026/Works-Beyond   ⭐ company, main
     │
     └── backup ────────→ SIVAGORAM/worksbeyondwebsite   (safe backup)
```

The production branch is **`main`**.

---

## Step 1: The company creates an empty repository

Signed in to the company GitHub account (`worksbeyond2026`), create a new repository:

- Name: `Works-Beyond`
- Visibility: **Private** is recommended

> **Important:** create it **completely empty**. Do **not** tick "Add a README", "Add .gitignore"
> or "Choose a license". An empty repository accepts the existing history on the first push with
> no merge conflicts.

## Step 2: The company adds the developer as a collaborator

1. Open the repository on GitHub, then **Settings**.
2. **Collaborators** (or **Manage access**), then **Add people**.
3. Enter the developer's GitHub username (for us: **SIVAGORAM**) and send the invitation.

The developer must sign in to GitHub and **accept the invitation** (from the email or
https://github.com/notifications). Until it is accepted, pushes are refused.

## Step 3: Check the project on the laptop

Open a terminal in `D:\Projects\Works Beyond\website`:

```bash
git status        # everything committed? which branch?
git remote -v     # where does origin point today?
```

## Step 4: Keep the personal repository as a backup

```bash
git remote rename origin backup
git remote -v     # backup -> SIVAGORAM/worksbeyondwebsite
```

## Step 5: Add the company repository as origin

```bash
git remote add origin https://github.com/worksbeyond2026/Works-Beyond.git
git remote -v
```

You should now see:

```text
backup  https://github.com/SIVAGORAM/worksbeyondwebsite.git (fetch)
backup  https://github.com/SIVAGORAM/worksbeyondwebsite.git (push)
origin  https://github.com/worksbeyond2026/Works-Beyond.git (fetch)
origin  https://github.com/worksbeyond2026/Works-Beyond.git (push)
```

## Step 6: Push everything to the company repository

Commit anything outstanding first, then push the current branch as `main` and make it the default
upstream:

```bash
git push -u origin HEAD:main
```

If Git asks you to sign in, use the GitHub account that was invited as a collaborator.

## Step 7: Verify

Open https://github.com/worksbeyond2026/Works-Beyond. The full Next.js project and its commit
history should be there.

---

## Step 8: Point Vercel at the company repository (required for production)

Vercel builds from whichever repository it is connected to. Until this step is done, live
deploys still come from the **backup** repository, so pushes to the company repository will not
reach the website.

1. In the GitHub organisation/account `worksbeyond2026`, install the **Vercel GitHub app** and give
   it access to `Works-Beyond` (Vercel prompts for this when connecting).
2. In Vercel, open the website project, then **Settings → Git**.
3. **Disconnect** the current repository and **Connect** `worksbeyond2026/Works-Beyond`.
4. Check **Production Branch** is `main` and **Root Directory** is the repository root (leave it
   empty: `package.json` is at the top level).
5. **Settings → Environment Variables** stay as they are. They live in Vercel, never in Git.
6. Push any commit (or click **Redeploy**) and confirm the new deployment shows the company
   repository as its source.

Optional, for full company ownership: move the Vercel project into a team owned by the company,
and point the domain `www.worksbeyond.com` at it.

---

## Everyday workflow from now on

```bash
git add .
git commit -m "Describe the change"
git push            # goes to the company repository (origin/main) and deploys
```

Optionally keep the personal backup up to date as well:

```bash
git push backup HEAD:main
```

> Pushing to `main` deploys to production once Vercel is connected (Step 8). Test locally first:
> `npm run build`, `npx eslint .`, `npx tsc --noEmit`, `npm test`.

---

## What never goes into the repository

- `.env.local` and any other `.env*` file with real values (already git-ignored).
- SMTP / Brevo / Resend keys, passwords and tokens. Set them in Vercel's Environment Variables.
- `.env.example` is committed on purpose: it lists the variable names with blank values.

---

## Questions

**What if the project is deleted from the laptop?**
Nothing is lost. Clone it again: `git clone https://github.com/worksbeyond2026/Works-Beyond.git`.

**What if the personal backup repository is deleted?**
Nothing changes. The company repository is fully independent.

**What if a developer is removed as a collaborator?**
They can no longer push. The company keeps the repository, its full history and the live site.

**How do we add another developer later?**
Repeat Step 2 for their GitHub username. They clone the company repository and push the same way.
