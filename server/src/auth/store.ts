import { User } from "../models/index.ts";

export interface UserRecord {
  id: string; email: string; name: string; picture?: string; role: "student" | "admin";
}
export interface UserStore {
  upsertGoogleUser(p: { sub: string; email: string; name: string; picture?: string; role: "student" | "admin" }): Promise<UserRecord>;
  findById(id: string): Promise<UserRecord | null>;
}

const toRec = (u: any): UserRecord => ({
  id: String(u._id), email: u.email, name: u.name, picture: u.picture, role: u.role,
});

export const mongoUserStore: UserStore = {
  async upsertGoogleUser(p) {
    const u = await User.findOneAndUpdate(
      { googleSub: p.sub },
      { $set: { email: p.email, name: p.name, picture: p.picture, role: p.role, lastLoginAt: new Date() },
        $setOnInsert: { googleSub: p.sub } },
      { upsert: true, new: true, runValidators: true },
    ).lean();
    return toRec(u);
  },
  async findById(id) {
    if (!/^[a-f\d]{24}$/i.test(id)) return null;
    const u = await User.findById(id).lean();
    return u ? toRec(u) : null;
  },
};
