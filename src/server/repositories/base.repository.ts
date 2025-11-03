import { Collection, Filter, OptionalUnlessRequiredId, UpdateFilter, FindOptions, ObjectId } from 'mongodb';

export interface PaginationOptions {
  page?: number;
  limit?: number;
  sort?: Record<string, 1 | -1>;
  projection?: Record<string, 1 | 0>;
  includeScore?: boolean;
}

export interface PaginatedResult<T> {
  data: T[];
  total: number;
  page: number;
  totalPages: number;
  hasNextPage: boolean;
  hasPrevPage: boolean;
}

export abstract class BaseRepository<T extends { _id?: ObjectId }> {
  protected abstract getCollection(): Promise<Collection<T>>;

  async findById(id: string | ObjectId): Promise<T | null> {
    const collection = await this.getCollection();
    const objectId = typeof id === 'string' ? new ObjectId(id) : id;
    return collection.findOne({ _id: objectId } as Filter<T>) as Promise<T | null>;
  }

  async find(
    filter: Filter<T> = {},
    options: PaginationOptions = {}
  ): Promise<T[]> {
    const collection = await this.getCollection();
    const { sort, projection, limit } = options;

    const findOptions: FindOptions<T> = {};
    if (sort) findOptions.sort = sort;
    if (projection) findOptions.projection = projection;
    if (limit) findOptions.limit = limit;

    return collection.find(filter, findOptions).toArray() as Promise<T[]>;
  }

  async search(
    filter: Filter<T>,
    options: PaginationOptions = {}
  ): Promise<PaginatedResult<T>> {
    const collection = await this.getCollection();
    const {
      page = 1,
      limit = 10,
      sort,
      projection,
      includeScore = false
    } = options;

    const skip = (page - 1) * limit;

    const findOptions: FindOptions<T> = { skip, limit };
    if (sort) findOptions.sort = sort;
    if (projection) findOptions.projection = projection;

    // For text search with score
    if (includeScore && '$text' in filter) {
      findOptions.projection = { ...findOptions.projection, score: { $meta: 'textScore' } };
      if (!findOptions.sort) {
        findOptions.sort = { score: { $meta: 'textScore' } } as any;
      }
    }

    const [data, total] = await Promise.all([
      collection.find(filter, findOptions).toArray() as Promise<T[]>,
      collection.countDocuments(filter)
    ]);

    const totalPages = Math.ceil(total / limit);

    return {
      data,
      total,
      page,
      totalPages,
      hasNextPage: page < totalPages,
      hasPrevPage: page > 1
    };
  }

  async create(data: OptionalUnlessRequiredId<T>): Promise<T> {
    const collection = await this.getCollection();
    const now = new Date();
    const docToInsert = {
      ...data,
      createdAt: now,
      updatedAt: now
    } as OptionalUnlessRequiredId<T>;

    const result = await collection.insertOne(docToInsert);
    return { ...docToInsert, _id: result.insertedId } as T;
  }

  async update(
    id: string | ObjectId,
    data: UpdateFilter<T> | Partial<T>
  ): Promise<T | null> {
    const collection = await this.getCollection();
    const objectId = typeof id === 'string' ? new ObjectId(id) : id;

    // If data doesn't have $set, wrap it
    const updateDoc: UpdateFilter<T> = ('$set' in data || '$unset' in data)
      ? data as UpdateFilter<T>
      : { $set: { ...data, updatedAt: new Date() } as any };

    const result = await collection.findOneAndUpdate(
      { _id: objectId } as Filter<T>,
      updateDoc,
      { returnDocument: 'after' }
    );

    return (result || null) as T | null;
  }

  async delete(id: string | ObjectId): Promise<boolean> {
    const collection = await this.getCollection();
    const objectId = typeof id === 'string' ? new ObjectId(id) : id;
    const result = await collection.deleteOne({ _id: objectId } as Filter<T>);
    return result.deletedCount > 0;
  }

  async count(filter: Filter<T> = {}): Promise<number> {
    const collection = await this.getCollection();
    return collection.countDocuments(filter);
  }

  async exists(filter: Filter<T>): Promise<boolean> {
    const collection = await this.getCollection();
    const doc = await collection.findOne(filter, { projection: { _id: 1 } });
    return !!doc;
  }

  async aggregate(pipeline: any[]): Promise<any[]> {
    const collection = await this.getCollection();
    return collection.aggregate(pipeline).toArray();
  }

  async distinct(field: string, filter: Filter<T> = {}): Promise<any[]> {
    const collection = await this.getCollection();
    return collection.distinct(field, filter);
  }
}
