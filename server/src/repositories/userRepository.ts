import { eq } from 'drizzle-orm';
import { db } from '../db/pool';
import { users } from '../db/schema';

export interface UserRecord {
  id: string;
  email: string;
  passwordHash: string;
  name: string;
  createdAt: Date;
}

export const userRepository = {
  async findByEmail(email: string): Promise<UserRecord | null> {
    const rows = await db.select().from(users).where(eq(users.email, email)).limit(1);
    return rows[0] ?? null;
  },

  async findById(id: string): Promise<UserRecord | null> {
    const rows = await db.select().from(users).where(eq(users.id, id)).limit(1);
    return rows[0] ?? null;
  },

  async create(input: { email: string; passwordHash: string; name: string }): Promise<UserRecord> {
    const rows = await db
      .insert(users)
      .values({
        email: input.email,
        passwordHash: input.passwordHash,
        name: input.name,
      })
      .returning();
    return rows[0]!;
  },
};
