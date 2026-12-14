import { Injectable, Inject, NotFoundException } from '@nestjs/common';
import { eq, and, isNull, or } from 'drizzle-orm';
import { DATABASE_TOKEN, type DrizzleDB } from '../../database/database.module';
import * as schema from '../../database/schema';
import { firstRow } from '../../common/db/first-row';
import { DEFAULT_CATEGORIES } from './default-categories';

@Injectable()
export class CategoriesService {
  constructor(@Inject(DATABASE_TOKEN) private db: DrizzleDB) {}

  async findAll(userId: string) {
    return this.db
      .select()
      .from(schema.categories)
      .where(
        or(
          eq(schema.categories.userId, userId),
          isNull(schema.categories.userId), // system defaults
        ),
      )
      .orderBy(schema.categories.sortOrder, schema.categories.name);
  }

  async findById(userId: string, id: string) {
    const [category] = await this.db
      .select()
      .from(schema.categories)
      .where(
        and(
          eq(schema.categories.id, id),
          or(eq(schema.categories.userId, userId), isNull(schema.categories.userId)),
        ),
      )
      .limit(1);

    if (!category) throw new NotFoundException('Category not found');
    return category;
  }

  async create(
    userId: string,
    data: { name: string; parentId?: string; icon?: string; color?: string },
  ) {
    const category = firstRow(
      await this.db
        .insert(schema.categories)
        .values({
          userId,
          name: data.name,
          parentId: data.parentId,
          icon: data.icon,
          color: data.color,
        })
        .returning(),
    );

    return category;
  }

  async update(
    userId: string,
    id: string,
    data: { name?: string; parentId?: string; icon?: string; color?: string; sortOrder?: number },
  ) {
    const category = await this.findById(userId, id);
    if (category.isSystem && !category.userId) {
      // System categories can't be modified, but user can create overrides
    }

    const [updated] = await this.db
      .update(schema.categories)
      .set(data)
      .where(and(eq(schema.categories.id, id), eq(schema.categories.userId, userId)))
      .returning();

    if (!updated) throw new NotFoundException('Category not found or is a system category');
    return updated;
  }

  async remove(userId: string, id: string) {
    const result = await this.db
      .delete(schema.categories)
      .where(
        and(
          eq(schema.categories.id, id),
          eq(schema.categories.userId, userId),
          eq(schema.categories.isSystem, false),
        ),
      );

    return result;
  }

  // Categorization rules
  async getRules(userId: string) {
    return this.db
      .select()
      .from(schema.categorizationRules)
      .where(eq(schema.categorizationRules.userId, userId))
      .orderBy(schema.categorizationRules.priority);
  }

  async createRule(
    userId: string,
    data: { categoryId: string; matchType: string; matchValue: string; priority?: number },
  ) {
    const rule = firstRow(
      await this.db
        .insert(schema.categorizationRules)
        .values({
          userId,
          categoryId: data.categoryId,
          matchType: data.matchType,
          matchValue: data.matchValue,
          priority: data.priority ?? 0,
        })
        .returning(),
    );

    return rule;
  }

  async deleteRule(userId: string, id: string) {
    return this.db
      .delete(schema.categorizationRules)
      .where(
        and(eq(schema.categorizationRules.id, id), eq(schema.categorizationRules.userId, userId)),
      );
  }

  // Seed default categories
  async seedDefaults() {
    const existing = await this.db
      .select({ id: schema.categories.id })
      .from(schema.categories)
      .where(eq(schema.categories.isSystem, true))
      .limit(1);

    if (existing.length > 0) return; // Already seeded

    const defaults = this.getDefaultCategories();

    for (const parent of defaults) {
      const parentRow = firstRow(
        await this.db
          .insert(schema.categories)
          .values({
            name: parent.name,
            icon: parent.icon,
            color: parent.color,
            isSystem: true,
            sortOrder: parent.sortOrder,
          })
          .returning(),
      );

      for (const child of parent.children || []) {
        await this.db.insert(schema.categories).values({
          name: child.name,
          parentId: parentRow.id,
          icon: child.icon,
          color: parent.color,
          isSystem: true,
          sortOrder: child.sortOrder,
        });
      }
    }
  }

  private getDefaultCategories() {
    return DEFAULT_CATEGORIES;
  }
}
