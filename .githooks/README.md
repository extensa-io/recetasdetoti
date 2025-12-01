# Git Hooks

This directory contains git hooks that are automatically configured when you run `npm install`.

## Pre-Push Hook

The `pre-push` hook runs automatically before every `git push` to ensure code quality:

- ✅ Runs `npm run build` to verify the code compiles
- ✅ Prevents pushing broken code to the repository
- ✅ Exits with error if build fails

### Setup

Hooks are automatically configured when running:
```bash
npm install  # triggers the "prepare" script
```

Or manually:
```bash
npm run prepare
```

### Bypassing the Hook (Emergency Only)

If you absolutely need to push without running the build:
```bash
git push --no-verify
```

**⚠️ Use sparingly!** This should only be used in emergencies.