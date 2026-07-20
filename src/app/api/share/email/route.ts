import { NextRequest, NextResponse } from 'next/server';
import { requireApproved, isDenied } from '@/lib/api-guard';
import { rateLimit } from '@/lib/rate-limit';

const BREVO_API_KEY = process.env.BREVO_API_KEY;
const BREVO_API_URL = 'https://api.brevo.com/v3/smtp/email';
const BREVO_SENDER_EMAIL = process.env.BREVO_SENDER_EMAIL || 'noreply@recetasdetoti.com';
const BREVO_SENDER_NAME = process.env.BREVO_SENDER_NAME || 'Recetas de Toti';
const APP_ORIGIN = (process.env.NEXT_PUBLIC_API_URL || process.env.NEXTAUTH_URL || '').replace(/\/$/, '');

// Escape user-provided strings before interpolating into HTML email bodies.
function escapeHtml(input: string): string {
  return input
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

// Only allow links back to our own app.
function isAllowedRecipeUrl(rawUrl: string): boolean {
  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') return false;
    if (!APP_ORIGIN) return true; // origin not configured — fall back to protocol check
    return parsed.origin === new URL(APP_ORIGIN).origin;
  } catch {
    return false;
  }
}

export async function POST(request: NextRequest) {
  try {
    // Require an authenticated, approved user (prevents open-relay abuse).
    const gate = await requireApproved();
    if (isDenied(gate)) return gate.response;

    // Rate limit per user: 10 shares per hour.
    const limit = rateLimit(`share-email:${gate.user.id}`, 10, 60 * 60 * 1000);
    if (!limit.allowed) {
      return NextResponse.json(
        { error: 'Too many share emails. Please try again later.' },
        { status: 429 }
      );
    }

    // Check if Brevo API key is configured
    if (!BREVO_API_KEY) {
      console.error('BREVO_API_KEY is not configured');
      return NextResponse.json(
        { error: 'Email service is not configured' },
        { status: 500 }
      );
    }

    const body = await request.json();
    const { to, recipeTitle, recipeDescription, recipeUrl } = body;

    // Validate required fields
    if (
      typeof to !== 'string' ||
      typeof recipeTitle !== 'string' ||
      typeof recipeUrl !== 'string' ||
      !to || !recipeTitle || !recipeUrl
    ) {
      return NextResponse.json(
        { error: 'Missing required fields: to, recipeTitle, recipeUrl' },
        { status: 400 }
      );
    }

    // Validate email format
    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    if (!emailRegex.test(to)) {
      return NextResponse.json(
        { error: 'Invalid email address' },
        { status: 400 }
      );
    }

    // Validate the link points back to our app.
    if (!isAllowedRecipeUrl(recipeUrl)) {
      return NextResponse.json(
        { error: 'Invalid recipe URL' },
        { status: 400 }
      );
    }

    // Escape user-controlled content before it enters the HTML body.
    const safeTitle = escapeHtml(recipeTitle);
    const safeDescription = typeof recipeDescription === 'string' ? escapeHtml(recipeDescription) : '';
    const safeUrl = escapeHtml(recipeUrl);

    // Prepare email content
    const subject = `Check out this recipe: ${recipeTitle}`;
    const htmlContent = `
      <!DOCTYPE html>
      <html>
      <head>
        <meta charset="UTF-8">
        <meta name="viewport" content="width=device-width, initial-scale=1.0">
        <style>
          body {
            font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, 'Helvetica Neue', Arial, sans-serif;
            line-height: 1.6;
            color: #3B2F2F;
            margin: 0;
            padding: 0;
            background-color: #f5f5f5;
          }
          .container {
            max-width: 600px;
            margin: 0 auto;
            background-color: #ffffff;
            padding: 40px;
            border-radius: 12px;
            box-shadow: 0 2px 8px rgba(0, 0, 0, 0.1);
          }
          .header {
            text-align: center;
            margin-bottom: 30px;
            border-bottom: 3px solid #E34234;
            padding-bottom: 20px;
          }
          .header h1 {
            color: #E34234;
            margin: 0;
            font-size: 28px;
          }
          .content {
            margin-bottom: 30px;
          }
          .content p {
            font-size: 16px;
            margin: 16px 0;
          }
          .recipe-title {
            font-size: 24px;
            font-weight: 600;
            color: #3B2F2F;
            margin: 20px 0 10px;
          }
          .recipe-description {
            font-size: 16px;
            color: #666;
            margin: 10px 0 20px;
          }
          .cta-button {
            display: inline-block;
            padding: 14px 32px;
            background-color: #E34234;
            color: #ffffff !important;
            text-decoration: none;
            border-radius: 8px;
            font-weight: 600;
            font-size: 16px;
            text-align: center;
            margin: 20px 0;
          }
          .footer {
            text-align: center;
            margin-top: 40px;
            padding-top: 20px;
            border-top: 1px solid #e5e7eb;
            font-size: 14px;
            color: #6b7280;
          }
        </style>
      </head>
      <body>
        <div class="container">
          <div class="header">
            <h1>🍽️ Recetas de Toti</h1>
          </div>
          <div class="content">
            <p>Someone thought you'd love this recipe!</p>
            <div class="recipe-title">${safeTitle}</div>
            ${safeDescription ? `<div class="recipe-description">${safeDescription}</div>` : ''}
            <p>Click the button below to view the full recipe:</p>
            <a href="${safeUrl}" class="cta-button">View Recipe</a>
          </div>
          <div class="footer">
            <p>This email was sent from Recetas de Toti</p>
            <p>If you have any questions, please contact us.</p>
          </div>
        </div>
      </body>
      </html>
    `;

    const textContent = `
Someone thought you'd love this recipe!

${recipeTitle}
${recipeDescription ? `\n${recipeDescription}\n` : ''}

View the full recipe here: ${recipeUrl}

This email was sent from Recetas de Toti
    `;

    // Send email via Brevo API
    const response = await fetch(BREVO_API_URL, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'api-key': BREVO_API_KEY,
      },
      body: JSON.stringify({
        sender: {
          name: BREVO_SENDER_NAME,
          email: BREVO_SENDER_EMAIL,
        },
        to: [
          {
            email: to,
          },
        ],
        subject,
        htmlContent,
        textContent,
      }),
    });

    if (!response.ok) {
      const errorData = await response.json();
      console.error('Brevo API error:', errorData);
      throw new Error(errorData.message || 'Failed to send email');
    }

    const data = await response.json();
    console.log('Email sent successfully:', data);

    return NextResponse.json({
      success: true,
      message: 'Email sent successfully',
      messageId: data.messageId,
    });
  } catch (error) {
    console.error('Error sending email:', error);
    return NextResponse.json(
      {
        error: error instanceof Error ? error.message : 'Failed to send email',
      },
      { status: 500 }
    );
  }
}