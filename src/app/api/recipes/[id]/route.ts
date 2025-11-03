import { NextRequest, NextResponse } from 'next/server';
import { ObjectId, Filter } from 'mongodb';
import { getDb } from '@/lib/mongodb';
import { IRecipe } from '@/server/models/recipe.model';

export async function GET(
  request: NextRequest,
  { params }: { params: { id: string } }
) {
  try {
    const { id } = params;

    if (!ObjectId.isValid(id)) {
      return NextResponse.json(
        { success: false, error: 'Invalid recipe ID' },
        { status: 400 }
      );
    }

    const db = await getDb();
    const recipes = db.collection<IRecipe>('recipes');

    const recipe = await recipes.findOne({ _id: new ObjectId(id) } as Filter<IRecipe>);

    if (!recipe) {
      return NextResponse.json(
        { success: false, error: 'Recipe not found' },
        { status: 404 }
      );
    }

    return NextResponse.json({
      success: true,
      data: recipe,
    });
  } catch (error) {
    console.error('Recipe fetch error:', error);
    return NextResponse.json(
      { success: false, error: 'Internal server error' },
      { status: 500 }
    );
  }
}

export async function PUT(
  request: NextRequest,
  { params }: { params: { id: string } }
) {
  try {
    const { id } = params;
    const updateData = await request.json();

    if (!ObjectId.isValid(id)) {
      return NextResponse.json(
        { success: false, error: 'Invalid recipe ID' },
        { status: 400 }
      );
    }

    const db = await getDb();
    const recipes = db.collection<IRecipe>('recipes');

    const result = await recipes.updateOne(
      { _id: new ObjectId(id) } as Filter<IRecipe>,
      { 
        $set: { 
          ...updateData, 
          updatedAt: new Date() 
        } 
      }
    );

    if (result.matchedCount === 0) {
      return NextResponse.json(
        { success: false, error: 'Recipe not found' },
        { status: 404 }
      );
    }

    return NextResponse.json({
      success: true,
      message: 'Recipe updated successfully',
    });
  } catch (error) {
    console.error('Recipe update error:', error);
    return NextResponse.json(
      { success: false, error: 'Internal server error' },
      { status: 500 }
    );
  }
}

export async function DELETE(
  request: NextRequest,
  { params }: { params: { id: string } }
) {
  try {
    const { id } = params;

    if (!ObjectId.isValid(id)) {
      return NextResponse.json(
        { success: false, error: 'Invalid recipe ID' },
        { status: 400 }
      );
    }

    const db = await getDb();
    const recipes = db.collection<IRecipe>('recipes');

    const result = await recipes.deleteOne({ _id: new ObjectId(id) } as Filter<IRecipe>);

    if (result.deletedCount === 0) {
      return NextResponse.json(
        { success: false, error: 'Recipe not found' },
        { status: 404 }
      );
    }

    return NextResponse.json({
      success: true,
      message: 'Recipe deleted successfully',
    });
  } catch (error) {
    console.error('Recipe deletion error:', error);
    return NextResponse.json(
      { success: false, error: 'Internal server error' },
      { status: 500 }
    );
  }
}