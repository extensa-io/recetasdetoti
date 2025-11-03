import { Document, Model, FilterQuery, UpdateQuery, QueryOptions } from 'mongoose';

export interface PaginationOptions {
  page?: number;
  limit?: number;
  sort?: any;
  populate?: string | string[];
  select?: string;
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

export abstract class BaseRepository<T extends Document> {
  protected model: Model<T>;

  constructor(model: Model<T>) {
    this.model = model;
  }

  async findById(id: string): Promise<T | null> {
    return this.model.findById(id).exec();
  }

  async find(
    filter: FilterQuery<T> = {},
    options: PaginationOptions = {}
  ): Promise<T[]> {
    const {
      sort,
      populate,
      select,
      limit
    } = options;

    let query = this.model.find(filter);

    if (sort) {
      query = query.sort(sort);
    }

    if (select) {
      query = query.select(select);
    }

    if (populate) {
      if (Array.isArray(populate)) {
        populate.forEach(p => query = query.populate(p));
      } else {
        query = query.populate(populate);
      }
    }

    if (limit) {
      query = query.limit(limit);
    }

    return query.exec();
  }

  async search(
    filter: FilterQuery<T>,
    options: PaginationOptions = {}
  ): Promise<PaginatedResult<T>> {
    const {
      page = 1,
      limit = 10,
      sort,
      populate,
      select,
      includeScore = false
    } = options;

    const skip = (page - 1) * limit;

    let query = this.model.find(filter);

    if (sort) {
      query = query.sort(sort);
    }

    if (select) {
      query = query.select(select);
    }

    if (includeScore && filter.$text) {
      query = query.select({ score: { $meta: 'textScore' } });
    }

    if (populate) {
      if (Array.isArray(populate)) {
        populate.forEach(p => query = query.populate(p));
      } else {
        query = query.populate(populate);
      }
    }

    const [data, total] = await Promise.all([
      query.skip(skip).limit(limit).exec(),
      this.model.countDocuments(filter).exec()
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

  async create(data: Partial<T>): Promise<T> {
    return this.model.create(data);
  }

  async update(
    id: string,
    data: UpdateQuery<T>,
    options: QueryOptions = {}
  ): Promise<T | null> {
    return this.model.findByIdAndUpdate(
      id,
      data,
      { new: true, runValidators: true, ...options }
    ).exec();
  }

  async delete(id: string): Promise<boolean> {
    const result = await this.model.findByIdAndDelete(id).exec();
    return !!result;
  }

  async count(filter: FilterQuery<T> = {}): Promise<number> {
    return this.model.countDocuments(filter).exec();
  }

  async exists(filter: FilterQuery<T>): Promise<boolean> {
    const doc = await this.model.findOne(filter).select('_id').exec();
    return !!doc;
  }

  async aggregate(pipeline: any[]): Promise<any[]> {
    return this.model.aggregate(pipeline).exec();
  }

  async distinct(field: string, filter: FilterQuery<T> = {}): Promise<any[]> {
    return this.model.distinct(field, filter).exec();
  }
}