import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  NotFoundException,
} from '@nestjs/common';
import { and, eq } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import * as schema from '../../database/schema';
import { createTestDatabase, fixtures, type TestDatabase } from '../../testing/test-database';
import { HouseholdsService } from './households.service';

describe('HouseholdsService against Postgres', () => {
  let t: TestDatabase;
  let service: HouseholdsService;
  let make: ReturnType<typeof fixtures>;

  beforeAll(async () => {
    t = await createTestDatabase();
    make = fixtures(t.db);
    service = new HouseholdsService(t.db);
  });
  afterAll(() => t.close());

  const MISSING = '00000000-0000-0000-0000-000000000000';

  /** A household created through the service, plus one extra user per role. */
  async function setup() {
    const owner = await make.user();
    const editor = await make.user();
    const viewer = await make.user();
    const stranger = await make.user();
    const household = await service.create(owner.id, 'Home');
    for (const [user, role] of [
      [editor, 'editor'],
      [viewer, 'viewer'],
    ] as const) {
      await t.db.insert(schema.householdMembers).values({
        householdId: household.id,
        userId: user.id,
        role,
      });
    }
    return { owner, editor, viewer, stranger, household };
  }

  const members = (householdId: string) =>
    t.db
      .select()
      .from(schema.householdMembers)
      .where(eq(schema.householdMembers.householdId, householdId));
  const shares = (householdId: string) =>
    t.db
      .select()
      .from(schema.sharedAccounts)
      .where(eq(schema.sharedAccounts.householdId, householdId));
  const memberId = async (householdId: string, userId: string) =>
    (await members(householdId)).find((m) => m.userId === userId)!.id;

  describe('create', () => {
    it('creates the household with an 8-char invite code and makes the creator the owner', async () => {
      const user = await make.user();

      const household = await service.create(user.id, 'Smiths');

      expect(household).toMatchObject({ name: 'Smiths', ownerId: user.id });
      expect(household.inviteCode).toMatch(/^[0-9a-f-]{8}$/);
      expect(await members(household.id)).toMatchObject([{ userId: user.id, role: 'owner' }]);
    });
  });

  describe('findUserHouseholds', () => {
    it('is empty for a user with no memberships', async () => {
      const user = await make.user();
      expect(await service.findUserHouseholds(user.id)).toEqual([]);
    });

    it("attaches the user's role in each household and omits households they are not in", async () => {
      const { owner, viewer, household } = await setup();
      const second = await service.create(viewer.id, 'Second');
      await service.create(owner.id, 'Owner only');

      const result = await service.findUserHouseholds(viewer.id);

      expect(result.map((h) => [h.id, h.role]).sort()).toEqual(
        [
          [household.id, 'viewer'],
          [second.id, 'owner'],
        ].sort(),
      );
    });
  });

  describe('findOne', () => {
    it('returns the household with its members, names and emails', async () => {
      const { owner, viewer, household } = await setup();

      const result = await service.findOne(viewer.id, household.id);

      expect(result).toMatchObject({ id: household.id, name: 'Home' });
      expect(result.members.map((m) => [m.userId, m.role, m.userName, m.userEmail])).toEqual(
        expect.arrayContaining([
          [owner.id, 'owner', owner.name, owner.email],
          [viewer.id, 'viewer', viewer.name, viewer.email],
        ]),
      );
      expect(result.members).toHaveLength(3);
    });

    it('rejects a non-member', async () => {
      const { stranger, household } = await setup();
      await expect(service.findOne(stranger.id, household.id)).rejects.toThrow(ForbiddenException);
    });
  });

  describe('owner-only operations', () => {
    const ownerOnly: [
      string,
      (s: HouseholdsService, userId: string, h: string, m: string) => Promise<unknown>,
    ][] = [
      ['updateName', (s, u, h) => s.updateName(u, h, 'New')],
      ['generateInviteCode', (s, u, h) => s.generateInviteCode(u, h)],
      ['updateMemberRole', (s, u, h, m) => s.updateMemberRole(u, h, m, 'editor')],
      ['removeMember', (s, u, h, m) => s.removeMember(u, h, m)],
      ['delete', (s, u, h) => s.delete(u, h)],
    ];

    for (const [name, call] of ownerOnly) {
      for (const who of ['editor', 'viewer'] as const) {
        it(`${name} rejects a ${who} and changes nothing`, async () => {
          const ctx = await setup();
          const before = await t.db
            .select()
            .from(schema.households)
            .where(eq(schema.households.id, ctx.household.id));
          const memberRows = await members(ctx.household.id);

          await expect(
            call(
              service,
              ctx[who].id,
              ctx.household.id,
              await memberId(ctx.household.id, ctx.viewer.id),
            ),
          ).rejects.toThrow('Only the owner can perform this action');

          expect(
            await t.db
              .select()
              .from(schema.households)
              .where(eq(schema.households.id, ctx.household.id)),
          ).toEqual(before);
          expect(await members(ctx.household.id)).toEqual(memberRows);
        });
      }

      it(`${name} rejects a non-member`, async () => {
        const ctx = await setup();
        await expect(
          call(
            service,
            ctx.stranger.id,
            ctx.household.id,
            await memberId(ctx.household.id, ctx.viewer.id),
          ),
        ).rejects.toThrow('Not a member of this household');
      });
    }
  });

  describe('updateName', () => {
    it('renames the household and bumps updatedAt', async () => {
      const { owner, household } = await setup();
      vi.useFakeTimers({ toFake: ['Date'] });
      vi.setSystemTime(new Date(Date.now() + 60_000));

      const updated = await service.updateName(owner.id, household.id, 'Renamed');

      vi.useRealTimers();
      expect(updated?.name).toBe('Renamed');
      expect(new Date(updated!.updatedAt).getTime()).toBeGreaterThan(
        new Date(household.updatedAt).getTime(),
      );
    });
  });

  describe('generateInviteCode', () => {
    it('rotates to a fresh code, and the old one stops working', async () => {
      const { owner, household, stranger } = await setup();

      const updated = await service.generateInviteCode(owner.id, household.id);

      expect(updated?.inviteCode).toMatch(/^[0-9a-f-]{8}$/);
      expect(updated?.inviteCode).not.toBe(household.inviteCode);
      await expect(service.joinByInviteCode(stranger.id, household.inviteCode!)).rejects.toThrow(
        NotFoundException,
      );
      await expect(
        service.joinByInviteCode(stranger.id, updated!.inviteCode!),
      ).resolves.toMatchObject({ id: household.id });
    });
  });

  describe('joinByInviteCode', () => {
    it('adds the user as a viewer, never with an elevated role', async () => {
      const { household, stranger } = await setup();

      await service.joinByInviteCode(stranger.id, household.inviteCode!);

      expect((await members(household.id)).find((m) => m.userId === stranger.id)?.role).toBe(
        'viewer',
      );
    });

    it('throws NotFoundException for an unknown invite code', async () => {
      const user = await make.user();
      await expect(service.joinByInviteCode(user.id, 'nope0000')).rejects.toThrow(
        NotFoundException,
      );
    });

    it('throws ConflictException when the user is already a member, without a duplicate row', async () => {
      const { viewer, household } = await setup();

      await expect(service.joinByInviteCode(viewer.id, household.inviteCode!)).rejects.toThrow(
        ConflictException,
      );

      expect(await members(household.id)).toHaveLength(3);
    });
  });

  describe('updateMemberRole', () => {
    it("changes a non-owner member's role", async () => {
      const { owner, viewer, household } = await setup();
      const id = await memberId(household.id, viewer.id);

      const updated = await service.updateMemberRole(owner.id, household.id, id, 'editor');

      expect(updated?.role).toBe('editor');
      expect((await members(household.id)).find((m) => m.id === id)?.role).toBe('editor');
    });

    it('refuses to change the owner role', async () => {
      const { owner, household } = await setup();
      await expect(
        service.updateMemberRole(
          owner.id,
          household.id,
          await memberId(household.id, owner.id),
          'viewer',
        ),
      ).rejects.toThrow(BadRequestException);
    });

    it('throws NotFoundException for a member of another household', async () => {
      const { owner, household } = await setup();
      const otherOwner = await make.user();
      const other = await service.create(otherOwner.id, 'Other');
      const foreignMember = await memberId(other.id, otherOwner.id);

      await expect(
        service.updateMemberRole(owner.id, household.id, foreignMember, 'editor'),
      ).rejects.toThrow(NotFoundException);
    });
  });

  describe('removeMember', () => {
    it('removes the member row', async () => {
      const { owner, viewer, household } = await setup();

      await service.removeMember(owner.id, household.id, await memberId(household.id, viewer.id));

      expect((await members(household.id)).map((m) => m.userId)).not.toContain(viewer.id);
    });

    it('refuses to let the owner remove themselves', async () => {
      const { owner, household } = await setup();
      await expect(
        service.removeMember(owner.id, household.id, await memberId(household.id, owner.id)),
      ).rejects.toThrow(BadRequestException);
    });

    it('throws NotFoundException for a member of another household and leaves it intact', async () => {
      const { owner, household } = await setup();
      const otherOwner = await make.user();
      const other = await service.create(otherOwner.id, 'Other');

      await expect(
        service.removeMember(owner.id, household.id, await memberId(other.id, otherOwner.id)),
      ).rejects.toThrow(NotFoundException);

      expect(await members(other.id)).toHaveLength(1);
    });
  });

  describe('shareAccount', () => {
    for (const who of ['owner', 'editor'] as const) {
      it(`lets the ${who} share their own account`, async () => {
        const ctx = await setup();
        const account = await make.account(ctx[who].id);

        const shared = await service.shareAccount(ctx[who].id, ctx.household.id, account.id);

        expect(shared).toMatchObject({
          householdId: ctx.household.id,
          accountId: account.id,
          sharedBy: ctx[who].id,
        });
      });
    }

    it('rejects a viewer and stores nothing', async () => {
      const { viewer, household } = await setup();
      const account = await make.account(viewer.id);

      await expect(service.shareAccount(viewer.id, household.id, account.id)).rejects.toThrow(
        'Insufficient permissions',
      );

      expect(await shares(household.id)).toEqual([]);
    });

    it("throws NotFoundException for an account the user doesn't own", async () => {
      const { owner, stranger, household } = await setup();
      const theirs = await make.account(stranger.id);

      await expect(service.shareAccount(owner.id, household.id, theirs.id)).rejects.toThrow(
        NotFoundException,
      );
      await expect(service.shareAccount(owner.id, household.id, MISSING)).rejects.toThrow(
        NotFoundException,
      );
    });

    it('throws ConflictException when the account is already shared', async () => {
      const { owner, household } = await setup();
      const account = await make.account(owner.id);
      await service.shareAccount(owner.id, household.id, account.id);

      await expect(service.shareAccount(owner.id, household.id, account.id)).rejects.toThrow(
        ConflictException,
      );

      expect(await shares(household.id)).toHaveLength(1);
    });
  });

  describe('unshareAccount', () => {
    it('removes the share for an editor', async () => {
      const { editor, household } = await setup();
      const account = await make.account(editor.id);
      await service.shareAccount(editor.id, household.id, account.id);

      await service.unshareAccount(editor.id, household.id, account.id);

      expect(await shares(household.id)).toEqual([]);
    });

    it('rejects a viewer and keeps the share', async () => {
      const { owner, viewer, household } = await setup();
      const account = await make.account(owner.id);
      await service.shareAccount(owner.id, household.id, account.id);

      await expect(service.unshareAccount(viewer.id, household.id, account.id)).rejects.toThrow(
        ForbiddenException,
      );

      expect(await shares(household.id)).toHaveLength(1);
    });
  });

  describe('getSharedAccounts', () => {
    it('returns the shared accounts with account and sharer details to any member, including viewers', async () => {
      const { owner, viewer, household } = await setup();
      const account = await make.account(owner.id, {
        name: 'Joint',
        type: 'savings',
        institutionName: 'Bank',
        currentBalance: 1234.5,
      });
      await service.shareAccount(owner.id, household.id, account.id);

      const result = await service.getSharedAccounts(viewer.id, household.id);

      expect(result).toHaveLength(1);
      expect(result[0]).toMatchObject({
        accountId: account.id,
        accountName: 'Joint',
        accountType: 'savings',
        institutionName: 'Bank',
        sharedBy: owner.id,
        sharedByName: owner.name,
      });
      expect(Number(result[0]!.currentBalance)).toBe(1234.5);
    });

    it('rejects a non-member', async () => {
      const { stranger, household } = await setup();
      await expect(service.getSharedAccounts(stranger.id, household.id)).rejects.toThrow(
        ForbiddenException,
      );
    });
  });

  describe('leave', () => {
    it("removes the membership and the leaver's shares, but not other members' shares", async () => {
      const { owner, editor, household } = await setup();
      const mine = await make.account(editor.id);
      const theirs = await make.account(owner.id);
      await service.shareAccount(editor.id, household.id, mine.id);
      await service.shareAccount(owner.id, household.id, theirs.id);

      await service.leave(editor.id, household.id);

      expect((await members(household.id)).map((m) => m.userId)).not.toContain(editor.id);
      expect((await shares(household.id)).map((s) => s.accountId)).toEqual([theirs.id]);
    });

    it('refuses to let the owner leave', async () => {
      const { owner, household } = await setup();
      await expect(service.leave(owner.id, household.id)).rejects.toThrow(BadRequestException);
      expect(await members(household.id)).toHaveLength(3);
    });

    it('throws NotFoundException for an unknown household', async () => {
      const user = await make.user();
      await expect(service.leave(user.id, MISSING)).rejects.toThrow(NotFoundException);
    });
  });

  describe('delete', () => {
    it('removes the household, its members and its shares, leaving other households alone', async () => {
      const { owner, household } = await setup();
      const account = await make.account(owner.id);
      await service.shareAccount(owner.id, household.id, account.id);
      const otherOwner = await make.user();
      const other = await service.create(otherOwner.id, 'Other');

      await service.delete(owner.id, household.id);

      expect(await members(household.id)).toEqual([]);
      expect(await shares(household.id)).toEqual([]);
      expect(
        await t.db.select().from(schema.households).where(eq(schema.households.id, household.id)),
      ).toEqual([]);
      expect(await members(other.id)).toHaveLength(1);
      expect(
        await t.db
          .select()
          .from(schema.accounts)
          .where(and(eq(schema.accounts.id, account.id))),
      ).toHaveLength(1);
    });
  });
});
