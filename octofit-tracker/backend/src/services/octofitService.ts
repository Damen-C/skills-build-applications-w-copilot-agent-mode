import { isValidObjectId } from 'mongoose';
import { Activity, Team, User, Workout } from '../models/index.js';

class ServiceError extends Error {
  constructor(public status: number, message: string) {
    super(message);
    this.name = 'ServiceError';
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function activityFocus(type: string) {
  const normalizedType = type.toLowerCase();
  if (['run', 'running', 'cycle', 'cycling', 'walk', 'walking', 'swim', 'swimming'].includes(normalizedType)) {
    return 'endurance';
  }
  if (['strength', 'weights', 'weight training'].includes(normalizedType)) return 'strength';
  return normalizedType;
}

export async function listActivities() {
  return Activity.find().sort({ occurredAt: -1 }).lean();
}

export async function createActivity(input: unknown) {
  if (!isRecord(input)) throw new ServiceError(400, 'Activity details are required');

  const { userId, teamId, type, minutes } = input;
  if (
    typeof userId !== 'string' ||
    !isValidObjectId(userId) ||
    typeof teamId !== 'string' ||
    !isValidObjectId(teamId) ||
    typeof type !== 'string' ||
    !type.trim() ||
    typeof minutes !== 'number' ||
    !Number.isFinite(minutes) ||
    minutes < 1
  ) {
    throw new ServiceError(400, 'A valid user, team, activity type, and positive minutes are required');
  }

  const [user, team] = await Promise.all([User.findById(userId), Team.findById(teamId)]);
  if (!user || !team) throw new ServiceError(404, 'The selected user or team does not exist');

  return Activity.create({
    user: user._id,
    team: team._id,
    type: type.trim(),
    minutes,
    points: minutes,
    occurredAt: new Date(),
  });
}

export async function listTeams() {
  return Team.find().lean();
}

export async function createTeam(input: unknown) {
  if (!isRecord(input)) throw new ServiceError(400, 'Team details are required');

  const { name, mascot, members } = input;
  if (typeof name !== 'string' || !name.trim()) throw new ServiceError(400, 'A team name is required');
  if (typeof mascot !== 'string' || !mascot.trim()) throw new ServiceError(400, 'A team mascot is required');
  if (members !== undefined && !Array.isArray(members)) {
    throw new ServiceError(400, 'Team members must be an array of user IDs');
  }

  const memberIds: string[] = members === undefined ? [] : members;
  if (memberIds.some((memberId) => typeof memberId !== 'string' || !isValidObjectId(memberId))) {
    throw new ServiceError(400, 'Every team member must have a valid user ID');
  }

  const uniqueMemberIds = [...new Set(memberIds)];
  const existingMembers = await User.find({ _id: { $in: uniqueMemberIds } }).select('_id').lean();
  if (existingMembers.length !== uniqueMemberIds.length) {
    throw new ServiceError(404, 'One or more team members do not exist');
  }

  return Team.create({ name: name.trim(), mascot: mascot.trim(), members: uniqueMemberIds });
}

export async function getLeaderboard() {
  const [teams, totals] = await Promise.all([
    Team.find().select('name').lean(),
    Activity.aggregate<{ _id: string; totalPoints: number }>([
      { $group: { _id: '$team', totalPoints: { $sum: '$points' } } },
    ]),
  ]);
  const pointsByTeam = new Map(totals.map(({ _id, totalPoints }) => [_id.toString(), totalPoints]));
  return teams
    .map((team) => ({
      teamName: team.name,
      totalPoints: pointsByTeam.get(team._id.toString()) ?? 0,
    }))
    .sort((left, right) => right.totalPoints - left.totalPoints || left.teamName.localeCompare(right.teamName))
    .map((team, index) => ({ ...team, rank: index + 1 }));
}

export async function suggestWorkouts(userEmail: string) {
  const user = await User.findOne({ email: userEmail.trim().toLowerCase() });
  if (!user) throw new ServiceError(404, 'No user was found for that email address');

  const recentActivity = await Activity.findOne({ user: user._id }).sort({ occurredAt: -1 }).lean();
  const goal = user.fitnessGoal.trim().toLowerCase();
  const activityTarget = recentActivity ? activityFocus(recentActivity.type) : undefined;
  const candidates = [...new Set([goal, activityTarget].filter((focus): focus is string => Boolean(focus)))];
  const workouts = await Workout.find().lean();
  const focus = candidates.find((candidate) => workouts.some((workout) => workout.focus.toLowerCase() === candidate));
  const matchingWorkouts = focus
    ? workouts.filter((workout) => workout.focus.toLowerCase() === focus)
    : workouts;
  const reason = focus === goal
    ? `Recommended based on your ${goal} goal.`
    : focus && recentActivity
      ? `Recommended based on your recent ${recentActivity.type} activity.`
      : 'Recommended based on your activity profile.';

  return matchingWorkouts.map((workout) => ({ ...workout, reason }));
}
