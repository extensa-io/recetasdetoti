import { NextRequest, NextResponse } from 'next/server';
import { getServerSession } from 'next-auth';
import { authOptions } from '@/lib/auth-config';
import { getUserCollection } from '@/server/models/user.model';

export async function GET(request: NextRequest) {
  try {
    const session = await getServerSession(authOptions);
    if (!session?.user?.email) {
      return NextResponse.json(
        { success: false, error: 'Unauthorized' },
        { status: 401 }
      );
    }

    const usersCollection = await getUserCollection();
    const user = await usersCollection.findOne({ email: session.user.email });

    if (!user) {
      return NextResponse.json(
        { success: false, error: 'User not found' },
        { status: 404 }
      );
    }

    const preferences = user.searchPreferences || {
      searchType: 'fulltext',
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
    const session = await getServerSession(authOptions);
    if (!session?.user?.email) {
      return NextResponse.json(
        { success: false, error: 'Unauthorized' },
        { status: 401 }
      );
    }

    const body = await request.json();
    const { searchType, autoSelectTopResult } = body;

    // Validate
    if (searchType && !['fulltext', 'semantic'].includes(searchType)) {
      return NextResponse.json(
        { success: false, error: 'Invalid search type' },
        { status: 400 }
      );
    }

    const usersCollection = await getUserCollection();
    const result = await usersCollection.findOneAndUpdate(
      { email: session.user.email },
      {
        $set: {
          searchPreferences: {
            searchType: searchType || 'fulltext',
            autoSelectTopResult: autoSelectTopResult ?? false,
          },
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
