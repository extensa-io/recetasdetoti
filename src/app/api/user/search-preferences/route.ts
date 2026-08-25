import { NextRequest, NextResponse } from 'next/server';
import { requireApproved, isDenied, readJsonBody } from '@/lib/api-guard';
import { getUserCollection } from '@/server/models/user.model';

export async function GET(request: NextRequest) {
  try {
    const gate = await requireApproved();
    if (isDenied(gate)) return gate.response;

    const usersCollection = await getUserCollection();
    const user = await usersCollection.findOne(
      { email: gate.user.email },
      { projection: { searchPreferences: 1 } }
    );

    if (!user) {
      return NextResponse.json(
        { success: false, error: 'User not found' },
        { status: 404 }
      );
    }

    const preferences = user.searchPreferences || {
      autoSelectTopResult: false,
    };

    return NextResponse.json({
      success: true,
      data: preferences,
    });
  } catch (error) {
    console.error('Error fetching search preferences:', error);
    return NextResponse.json(
      { success: false, error: 'Internal server error' },
      { status: 500 }
    );
  }
}

export async function POST(request: NextRequest) {
  try {
    const gate = await requireApproved();
    if (isDenied(gate)) return gate.response;

    const parsed = await readJsonBody<{ autoSelectTopResult?: unknown }>(request);
    if (!parsed.ok) return parsed.response;
    const { autoSelectTopResult } = parsed.body;

    if (typeof autoSelectTopResult !== 'boolean') {
      return NextResponse.json(
        { success: false, error: 'autoSelectTopResult must be a boolean' },
        { status: 400 }
      );
    }

    const usersCollection = await getUserCollection();
    const result = await usersCollection.findOneAndUpdate(
      { email: gate.user.email },
      {
        // Set the individual field, not the whole subdocument: replacing
        // `searchPreferences` wholesale would silently drop any other
        // preference the object grows later.
        $set: {
          'searchPreferences.autoSelectTopResult': autoSelectTopResult,
          updatedAt: new Date(),
        },
      },
      { returnDocument: 'after' }
    );

    if (!result) {
      return NextResponse.json(
        { success: false, error: 'User not found' },
        { status: 404 }
      );
    }

    return NextResponse.json({
      success: true,
      data: result.searchPreferences,
    });
  } catch (error) {
    console.error('Error updating search preferences:', error);
    return NextResponse.json(
      { success: false, error: 'Internal server error' },
      { status: 500 }
    );
  }
}
