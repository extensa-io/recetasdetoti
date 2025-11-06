# Deployment Guide - Las Recetas de Toti

This guide walks you through deploying Las Recetas de Toti to Vercel with MongoDB Atlas.

## Prerequisites

Before deploying, ensure you have:

1. **Vercel Account** - [Sign up at vercel.com](https://vercel.com/signup)
2. **MongoDB Atlas Account** - [Sign up at mongodb.com/cloud/atlas](https://www.mongodb.com/cloud/atlas/register)
3. **Anthropic API Key** - [Get from console.anthropic.com](https://console.anthropic.com/)
4. **Voyage AI API Key** - [Get from voyageai.com](https://www.voyageai.com/)
5. **Google Cloud Console** - For OAuth credentials (optional, but recommended)

---

## Step 1: Set Up MongoDB Atlas

### Create a Cluster

1. Log in to [MongoDB Atlas](https://cloud.mongodb.com/)
2. Click "Build a Database"
3. Choose a tier:
   - **Free Tier (M0)**: Perfect for development and small projects
   - **Paid Tiers**: For production with higher traffic
4. Select your cloud provider and region (choose closest to your users)
5. Name your cluster (e.g., `recetas-cluster`)
6. Click "Create Cluster"

### Configure Database Access

1. Go to **Database Access** in the left sidebar
2. Click "Add New Database User"
3. Choose "Password" authentication
4. Create a username and **strong password** (save these!)
5. Set user privileges to "Read and write to any database"
6. Click "Add User"

### Configure Network Access

1. Go to **Network Access** in the left sidebar
2. Click "Add IP Address"
3. Click "Allow Access from Anywhere" (0.0.0.0/0)
   - This is required for Vercel's dynamic IPs
   - MongoDB Atlas has built-in security layers
4. Click "Confirm"

### Get Your Connection String

1. Go to **Database** in the left sidebar
2. Click "Connect" on your cluster
3. Choose "Connect your application"
4. Select "Node.js" and version "4.1 or later"
5. Copy the connection string (looks like):
   ```
   mongodb+srv://<username>:<password>@cluster.mongodb.net/?retryWrites=true&w=majority
   ```
6. Replace `<username>` with your database user
7. Replace `<password>` with your database password
8. Add your database name after `.net/`: `/recetas-de-toti`
9. Final format:
   ```
   mongodb+srv://username:password@cluster.mongodb.net/recetas-de-toti?retryWrites=true&w=majority
   ```

### Enable Vector Search (Required for AI Features)

1. In MongoDB Atlas, go to your cluster
2. Click on "Atlas Search"
3. Click "Create Search Index"
4. Choose "JSON Editor"
5. Select your database (`recetas-de-toti`) and collection (`recipes`)
6. Use this configuration:
   ```json
   {
     "mappings": {
       "dynamic": true,
       "fields": {
         "embedding.vector": {
           "type": "knnVector",
           "dimensions": 1024,
           "similarity": "cosine"
         },
         "title": {
           "type": "string"
         },
         "content": {
           "type": "string"
         },
         "tags": {
           "type": "string"
         }
       }
     }
   }
   ```
7. Name the index `recipe_vector_search`
8. Click "Create Search Index"

---

## Step 2: Set Up Google OAuth (Optional)

### Create OAuth Credentials

1. Go to [Google Cloud Console](https://console.cloud.google.com/)
2. Create a new project or select existing one
3. Enable the **Google+ API**
4. Go to **Credentials** → **Create Credentials** → **OAuth client ID**
5. Choose "Web application"
6. Configure:
   - **Authorized JavaScript origins**:
     - `http://localhost:3000` (for local development)
     - `https://your-app-name.vercel.app` (your production URL)
   - **Authorized redirect URIs**:
     - `http://localhost:3000/api/auth/callback/google`
     - `https://your-app-name.vercel.app/api/auth/callback/google`
7. Save your **Client ID** and **Client Secret**

---

## Step 3: Deploy to Vercel

### Option A: Deploy via Vercel Dashboard

1. Go to [vercel.com](https://vercel.com/)
2. Click "Add New Project"
3. Import your Git repository (GitHub, GitLab, or Bitbucket)
4. Configure project:
   - **Framework Preset**: Next.js (auto-detected)
   - **Root Directory**: `./`
   - **Build Command**: `npm run build`
   - **Output Directory**: `.next` (auto-filled)
5. Click "Deploy"

### Option B: Deploy via Vercel CLI

```bash
# Install Vercel CLI
npm i -g vercel

# Login to Vercel
vercel login

# Deploy
vercel

# Deploy to production
vercel --prod
```

---

## Step 4: Configure Environment Variables in Vercel

After deploying, you need to add environment variables:

1. Go to your project in Vercel dashboard
2. Click **Settings** → **Environment Variables**
3. Add each variable below:

### Required Environment Variables

| Variable | Value | Description |
|----------|-------|-------------|
| `MONGODB_URI` | `mongodb+srv://username:password@cluster.mongodb.net/recetas-de-toti?retryWrites=true&w=majority` | MongoDB Atlas connection string |
| `MONGODB_DATABASE` | `recetas-de-toti` | Database name |
| `NEXTAUTH_URL` | `https://your-app-name.vercel.app` | Your production URL |
| `NEXTAUTH_SECRET` | Generate with `openssl rand -base64 32` | Unique secret for production |
| `ANTHROPIC_API_KEY` | `sk-ant-...` | Your Anthropic API key |
| `VOYAGE_API_KEY` | `pa-...` | Your Voyage AI API key |
| `GOOGLE_CLIENT_ID` | `xxx.apps.googleusercontent.com` | Google OAuth Client ID |
| `GOOGLE_CLIENT_SECRET` | `GOCSPX-...` | Google OAuth Client Secret |
| `NODE_ENV` | `production` | Environment mode |
| `NEXT_PUBLIC_API_URL` | `https://your-app-name.vercel.app` | Public API URL |

### Optional Environment Variables

| Variable | Default | Description |
|----------|---------|-------------|
| `API_PORT` | `3000` | API port (Vercel handles this) |
| `API_HOST` | `0.0.0.0` | API host |
| `RATE_LIMIT_TTL` | `60` | Rate limit time window (seconds) |
| `RATE_LIMIT_MAX` | `100` | Max requests per window |

### Generate NEXTAUTH_SECRET

Run this command locally:
```bash
openssl rand -base64 32
```

Copy the output and use it as your `NEXTAUTH_SECRET` value in Vercel.

**Important**: Use a different secret for production than development!

---

## Step 5: Redeploy with Environment Variables

After adding all environment variables:

1. Go to **Deployments** tab
2. Click on the latest deployment
3. Click "⋯" (three dots) → **Redeploy**
4. Check "Use existing Build Cache"
5. Click "Redeploy"

This ensures your app picks up the new environment variables.

---

## Step 6: Verify Deployment

### Check Application Health

1. Visit your production URL: `https://your-app-name.vercel.app`
2. Check the health endpoint: `https://your-app-name.vercel.app/api/health`
   - Should return: `{"status":"ok","timestamp":"..."}`

### Test Authentication

1. Click "Sign in with Google"
2. Authorize the app
3. Verify you're logged in

### Test Recipe Features

1. Search for recipes
2. View a recipe detail page
3. Test checkboxes (marking ingredients/steps as complete)
4. If admin: Try creating/editing a recipe

### Test AI Features

1. Try vector search (semantic search for recipes)
2. If admin: Upload an image to extract recipe text (Claude Vision)
3. Test cooking assistance chat (if implemented)

---

## Step 7: Set Up Custom Domain (Optional)

1. Go to your project in Vercel
2. Click **Settings** → **Domains**
3. Add your custom domain
4. Follow Vercel's instructions to update DNS records
5. Update environment variables:
   - `NEXTAUTH_URL` → `https://yourdomain.com`
   - `NEXT_PUBLIC_API_URL` → `https://yourdomain.com`
6. Update Google OAuth redirect URIs to include your custom domain
7. Redeploy

---

## Troubleshooting

### Build Fails

**Error**: `Module not found` or dependency issues

**Solution**:
```bash
# Clean install locally
rm -rf node_modules package-lock.json
npm install

# Test build locally
npm run build

# If successful, commit and push
git add package-lock.json
git commit -m "Fix dependencies"
git push
```

### Database Connection Fails

**Error**: `MongoServerError: Authentication failed`

**Solutions**:
1. Verify `MONGODB_URI` is correct in Vercel environment variables
2. Check username and password are properly URL-encoded
3. Ensure database user has correct permissions in MongoDB Atlas
4. Verify Network Access allows `0.0.0.0/0` in MongoDB Atlas

**Error**: `MongooseServerSelectionError: Could not connect to any servers`

**Solutions**:
1. Check MongoDB Atlas cluster is running (not paused)
2. Verify Network Access in MongoDB Atlas
3. Check connection string format is correct

### OAuth Not Working

**Error**: `Redirect URI mismatch`

**Solution**:
1. Go to Google Cloud Console → Credentials
2. Edit your OAuth client
3. Ensure redirect URI exactly matches:
   ```
   https://your-app-name.vercel.app/api/auth/callback/google
   ```
4. No trailing slashes, exact match required

### Vector Search Not Working

**Solution**:
1. Verify Atlas Search index is created and active
2. Check index name is `recipe_vector_search`
3. Ensure `embedding.vector` field has correct dimensions (1024)
4. Wait a few minutes for index to finish building

### Environment Variables Not Working

**Solution**:
1. Check variable names are exactly correct (case-sensitive)
2. Verify no extra spaces in values
3. After adding/changing variables, **redeploy** the project
4. Don't just redeploy, click "⋯" → "Redeploy" to clear cache

---

## Monitoring and Logs

### View Application Logs

1. Go to your project in Vercel
2. Click on a deployment
3. Click **Functions** tab to see serverless function logs
4. Look for errors or warnings

### Check Performance

1. Vercel provides **Analytics** (may require paid plan)
2. Monitor response times and errors
3. Check MongoDB Atlas metrics for database performance

---

## Cost Considerations

### Free Tier Limits

**Vercel Free Tier**:
- Unlimited deployments
- 100 GB bandwidth/month
- Serverless function execution limits

**MongoDB Atlas Free Tier (M0)**:
- 512 MB storage
- Shared CPU/RAM
- No backup/restore
- Good for development and small projects

**Anthropic API**:
- Pay-as-you-go pricing
- ~$3 per 1M input tokens (Claude Sonnet)
- Monitor usage in Anthropic Console

**Voyage AI**:
- Pay-as-you-go pricing
- Check current rates at voyageai.com

### Scaling Up

When you need more:
- **Vercel**: Upgrade to Pro ($20/month) for more bandwidth and features
- **MongoDB Atlas**: Upgrade to M10+ for dedicated resources and backups
- Consider implementing caching for AI responses to reduce API costs

---

## Security Best Practices

1. **Never commit `.env` files** to Git
2. **Use strong secrets** - generate with `openssl rand -base64 32`
3. **Rotate secrets regularly** - especially NEXTAUTH_SECRET
4. **Use different secrets** for development and production
5. **Enable MongoDB IP whitelist** if possible (Vercel may require 0.0.0.0/0)
6. **Monitor API usage** in Anthropic and Voyage AI consoles
7. **Set up rate limiting** - configure `RATE_LIMIT_MAX` appropriately
8. **Review Vercel logs** regularly for suspicious activity

---

## Support and Resources

- **Vercel Documentation**: [vercel.com/docs](https://vercel.com/docs)
- **MongoDB Atlas Documentation**: [docs.atlas.mongodb.com](https://docs.atlas.mongodb.com/)
- **Next.js Documentation**: [nextjs.org/docs](https://nextjs.org/docs)
- **Anthropic API Documentation**: [docs.anthropic.com](https://docs.anthropic.com/)
- **Voyage AI Documentation**: [docs.voyageai.com](https://docs.voyageai.com/)

---

## Quick Reference Commands

```bash
# Generate NextAuth secret
openssl rand -base64 32

# Test build locally
npm run build

# Deploy to Vercel (CLI)
vercel --prod

# View logs (CLI)
vercel logs

# Environment variables (CLI)
vercel env ls
vercel env add VARIABLE_NAME
vercel env rm VARIABLE_NAME
```

---

## Checklist

Before going live, verify:

- [ ] MongoDB Atlas cluster is running
- [ ] MongoDB Atlas vector search index is created
- [ ] All environment variables are set in Vercel
- [ ] `NEXTAUTH_URL` matches production URL
- [ ] Google OAuth redirect URIs include production URL
- [ ] Health endpoint returns `{"status":"ok"}`
- [ ] Can sign in with Google
- [ ] Can search recipes
- [ ] Can view recipe details
- [ ] Admin can create/edit recipes
- [ ] Image upload and extraction works
- [ ] Vector search returns relevant results
- [ ] No errors in Vercel function logs
- [ ] Custom domain configured (if applicable)

---

**Congratulations!** 🎉

Your recipe management app is now deployed and ready to use!
