import { createContext, use, useCallback, useEffect, useMemo, useState, type ReactNode } from "react";
import { supabase } from "@/lib/supabase";
import { useAuth } from "@/contexts/auth-context";
import { useNotifications } from "@/contexts/notifications-context";
import type { Friendship, MovieRecommendation, UserProfile } from "@/types/social";
import { toast } from "~/state/ui";

export interface Person { friendship: Friendship; userId: string; nickname: string | null }

interface Social {
  userId: string;
  /** Friends, sharing and recommendations need an account. */
  signedIn: boolean;
  profile: UserProfile | null;
  friends: Person[];
  received: Person[];
  sent: Person[];
  recommendations: MovieRecommendation[];
  loading: boolean;
  reload: () => Promise<void>;
  saveProfile: (changes: { nickname?: string; bio?: string | null }) => Promise<string | null>;
  request: (userId: string) => Promise<boolean>;
  accept: (friendshipId: number) => Promise<boolean>;
  /** Declines, cancels or unfriends: all three delete the friendship. */
  dissolve: (friendshipId: number) => Promise<boolean>;
  markRecommendationsRead: () => Promise<void>;
}

const SocialContext = createContext<Social | null>(null);

async function nicknames(ids: string[]) {
  if (ids.length === 0) return new Map<string, string | null>();
  const { data } = await supabase.from("user_profiles").select("user_id, nickname").in("user_id", [...new Set(ids)]);
  return new Map((data ?? []).map((p) => [p.user_id as string, p.nickname as string | null]));
}

export function SocialProvider({ userId, children }: { userId: string; children: ReactNode }) {
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [people, setPeople] = useState<Person[]>([]);
  const [recommendations, setRecommendations] = useState<MovieRecommendation[]>([]);
  const [loading, setLoading] = useState(true);
  const { notifications } = useNotifications();
  const signedIn = useAuth().user?.id === userId;

  const reload = useCallback(async () => {
    if (!signedIn) { setProfile(null); setPeople([]); setRecommendations([]); setLoading(false); return; }
    const [own, ships, recs] = await Promise.all([
      supabase.from("user_profiles").select("*").eq("user_id", userId).maybeSingle(),
      supabase.from("friendships").select("*").or(`requester_id.eq.${userId},addressee_id.eq.${userId}`),
      supabase.from("movie_recommendations").select("*")
        .or(`from_user_id.eq.${userId},to_user_id.eq.${userId}`).order("created_at", { ascending: false }),
    ]);
    const friendships = (ships.data ?? []) as Friendship[];
    const rows = (recs.data ?? []) as MovieRecommendation[];
    const other = (f: Friendship) => (f.requester_id === userId ? f.addressee_id : f.requester_id);
    const names = await nicknames([...friendships.map(other), ...rows.flatMap((r) => [r.from_user_id, r.to_user_id])]);

    if (own.data) setProfile(own.data as UserProfile);
    if (!ships.error) {
      setPeople(friendships.map((f) => ({ friendship: f, userId: other(f), nickname: names.get(other(f)) ?? null })));
    }
    if (!recs.error) {
      setRecommendations(rows.map((r) => ({
        ...r,
        from_nickname: names.get(r.from_user_id) ?? null,
        to_nickname: names.get(r.to_user_id) ?? null,
      })));
    }
    setLoading(false);
  }, [userId, signedIn]);

  // A new notification means a request, an acceptance or a recommendation arrived.
  const newest = notifications[0]?.id ?? 0;
  useEffect(() => { void reload(); }, [reload, newest]);

  const change = useCallback(async (work: PromiseLike<{ error: unknown }>) => {
    const { error } = await work;
    if (error) {
      console.error("Friends update failed:", error);
      toast("That didn’t go through. Try again.", "error");
      return false;
    }
    await reload();
    return true;
  }, [reload]);

  const value = useMemo<Social>(() => ({
    userId,
    signedIn,
    profile,
    friends: people.filter((p) => p.friendship.status === "accepted"),
    received: people.filter((p) => p.friendship.status === "pending" && p.friendship.addressee_id === userId),
    sent: people.filter((p) => p.friendship.status === "pending" && p.friendship.requester_id === userId),
    recommendations,
    loading,
    reload,
    async saveProfile(changes) {
      const { error } = await supabase.from("user_profiles")
        .update({ ...changes, updated_at: new Date().toISOString() }).eq("user_id", userId);
      if (error) return error.code === "23505" ? "That nickname is taken." : "Couldn’t save. Try again.";
      setProfile((current) => (current ? { ...current, ...changes } : current));
      return null;
    },
    request: (target) => change(supabase.from("friendships").insert({ requester_id: userId, addressee_id: target })),
    accept: (id) => change(supabase.from("friendships").update({ status: "accepted" }).eq("id", id)),
    dissolve: (id) => change(supabase.from("friendships").delete().eq("id", id)),
    async markRecommendationsRead() {
      const unread = recommendations.filter((r) => r.to_user_id === userId && !r.is_read).map((r) => r.id);
      if (unread.length === 0) return;
      const { error } = await supabase.from("movie_recommendations").update({ is_read: true }).in("id", unread);
      if (!error) setRecommendations((list) => list.map((r) => (unread.includes(r.id) ? { ...r, is_read: true } : r)));
    },
  }), [userId, signedIn, profile, people, recommendations, loading, reload, change]);

  return <SocialContext value={value}>{children}</SocialContext>;
}

export function useSocial() {
  const social = use(SocialContext);
  if (!social) throw new Error("useSocial needs a SocialProvider");
  return social;
}
