import { eq, and, or, asc, desc, sql, inArray, gte, lte, lt, isNull, isNotNull } from "drizzle-orm";
import { randomUUID } from "crypto";
import { db, pool } from "./db";
import { type Area, type Skill, type InsertArea, type InsertSkill, type Project, type InsertProject, type User, type Session, type JournalCharacter, type InsertJournalCharacter, type JournalPlace, type InsertJournalPlace, type JournalShadow, type InsertJournalShadow, type JournalShadowPage, type InsertJournalShadowPage, type ProfileValue, type InsertProfileValue, type ProfileLike, type InsertProfileLike, type ProfileExperience, type InsertProfileExperience, type ProfileContribution, type InsertProfileContribution, type ProfileMission, type InsertProfileMission, type ProfileAboutEntry, type InsertProfileAboutEntry, type ProfileConcept, type InsertProfileConcept, type ProfileLimitingBelief, type InsertProfileLimitingBelief, type JournalLearning, type InsertJournalLearning, type JournalStrategy, type InsertJournalStrategy, type JournalDiscovery, type InsertJournalDiscovery, type JournalStruggle, type InsertJournalStruggle, type JournalQuestion, type InsertJournalQuestion, type JournalTool, type InsertJournalTool, type JournalThought, type InsertJournalThought, type InsertUserSkillsProgress, type SourceDescription, type InsertSourceDescription, type SourceGrowth, type InsertSourceGrowth, type SourceObjective, type InsertSourceObjective, type SourceBelief, type InsertSourceBelief, type SourceVision, type InsertSourceVision, type SourcePowers, type InsertSourcePowers, type SourceBug, type InsertSourceBug, type SourceBugReflexion, type SourceBugRecord, type InsertSourceBugRecord, type NodeError, type InsertNodeError, type NodeErrorRecord, type InsertNodeErrorRecord, type GlobalSkill, type InsertGlobalSkill, type Habit, type InsertHabit, type HabitRecord, type InsertHabitRecord, type SpaceRepetitionPractice, type InsertSpaceRepetitionPractice, type Book, type InsertBook, type BookReadingSession, type InsertBookReadingSession, type BookWishlistItem, type InsertBookWishlistItem, type FinancialGoal, type InsertFinancialGoal, type BudgetQuarter, type InsertBudgetQuarter, type BudgetCategory, type InsertBudgetCategory, type IncomeSource, type InsertIncomeSource, type DollarRate, type InsertDollarRate, type PersonalIncome, type InsertPersonalIncome, type SavingMission, type InsertSavingMission, type RewiringTracker, type InsertRewiringTracker, type RewiringTrackerRecord, type InsertRewiringTrackerRecord, type BodyProgressRow, type InsertBodyProgress, type TodayTaskSlot, type InsertTodayTaskSlot, type TodayTaskSubstep, type HabitSubstep, type ManualTodayTask, type InsertManualTodayTask, type TodayActivity, todayActivities, type MealTrackerDay, type InsertMealTrackerDay, type MealTrackerCustomOption, type InsertMealTrackerCustomOption, type MealTrackerDish, type InsertMealTrackerDish, type MealTrackerMeta, type QuestionProblem, type InsertQuestionProblem, type QuestionItem, type InsertQuestionItem, type QuestionProblemWithItems, type EvidenceBoardRow, evidenceBoards, type LifeGoalsRow, type LifeGoalItem, type CompletedLifeGoal, lifeGoals, questionProblems, questionItems, areas, skills, projects, users, sessions, journalCharacters, journalPlaces, journalShadows, journalShadowPages, profileValues, profileLikes, profileExperiences, profileContributions, profileMissions, profileAboutEntries, profileConcepts, profileLimitingBeliefs, journalLearnings, journalStrategies, journalDiscoveries, journalStruggles, journalQuestions, journalTools, journalThoughts, userSkillsProgress, sourceDescriptions, sourceGrowth, sourceObjectives, sourceBeliefs, sourceVision, sourcePowers, sourceBugs, sourceBugRecords, nodeErrors, nodeErrorRecords, globalSkills, habits, habitRecords, spaceRepetitionPractices, booksLibrary, bookReadingSessions, bookWishlist, financialGoals, budgetQuarters, budgetCategories, incomeSources, dollarRates, personalIncomes, savingMissions, rewiringTrackers, rewiringTrackerRecords, bodyProgress, todayTaskSlots, todayTaskSubsteps, habitSubsteps, todayPriorities, todayImprovementFocus, taskTimers, type TaskTimerRow, manualTodayTasks, mealTrackerDays, mealTrackerCustomOptions, mealTrackerDishes, mealTrackerMeta } from "@shared/schema";

const normalizeSourceBugStatus = (status: string): "identificado" | "debugueando" | "debugueado" => {
  if (status === "activo") return "identificado";
  if (status === "neutralizado") return "debugueando";
  if (status === "desactivado") return "debugueado";
  if (status === "debugueando" || status === "debugueado") return status;
  return "identificado";
};

// Campos del bug (Journal) que no tiene el error de nodo: se pasan al crearlo desde el feedback.
export interface NodeErrorBugOverrides {
  accion?: string;
  desc?: string;
  categoria?: "" | "ups" | "stretch" | "alto-riesgo" | "aha";
  barMode?: "victorias" | "ved" | "ninguna";
  reflexiones?: SourceBugReflexion[];
}

export interface IStorage {
  // Users
  createUser(username: string, password: string): Promise<User>;
  getUserByUsername(username: string): Promise<User | undefined>;
  getUserById(id: string): Promise<User | undefined>;
  verifyUserPassword(username: string, password: string): Promise<User | undefined>;
  setUserPassword(userId: string, password: string): Promise<User | undefined>;
  updateUserProfile(userId: string, profile: { profileMission?: string; profileValues?: string; profileLikes?: string; profileAbout?: string }): Promise<User | undefined>;
  updateUserTrackerOrder(userId: string, order: string[]): Promise<User | undefined>;
  updateUserRadarMaps(userId: string, data: Record<string, unknown>): Promise<User | undefined>;

  // Sessions
  createSession(userId: string, expiresAt: Date): Promise<Session>;
  getSession(id: string): Promise<Session | undefined>;
  deleteSession(id: string): Promise<void>;
  deleteExpiredSessions(): Promise<void>;

  // Areas
  getAreas(userId: string): Promise<Area[]>;
  getArchivedAreas(userId: string): Promise<Area[]>;
  getArea(id: string): Promise<Area | undefined>;
  createArea(area: InsertArea): Promise<Area>;
  updateArea(id: string, area: Partial<InsertArea>): Promise<Area | undefined>;
  addAreaXp(areaId: string, delta: number): Promise<Area | undefined>;
  initializeAreaXpFromMastered(): Promise<void>;
  activateDueUpcomingAreas(userId: string): Promise<void>;
  deleteArea(id: string): Promise<void>;
  archiveArea(id: string): Promise<Area | undefined>;
  unarchiveArea(id: string): Promise<Area | undefined>;

  // Skills
  getSkills(areaId: string): Promise<Skill[]>;
  getProjectSkills(projectId: string): Promise<Skill[]>;
  getAllSkillIdsInScope(scope: { areaId?: string; projectId?: string }): Promise<string[]>;
  getSkillRootScopes(skillIds: string[]): Promise<Map<string, { areaId: string | null; projectId: string | null }>>;
  getSkill(id: string): Promise<Skill | undefined>;
  createSkill(skill: InsertSkill): Promise<Skill>;
  updateSkill(id: string, skill: Partial<InsertSkill>): Promise<Skill | undefined>;
  deleteSkill(id: string): Promise<void>;
  countSkillsInLevel(areaId: string, level: number): Promise<number>;
  countProjectSkillsInLevel(projectId: string, level: number): Promise<number>;
  markAreaSkillsCompletionStar(areaId: string): Promise<void>;
  markProjectSkillsCompletionStar(projectId: string): Promise<void>;
  recalculateFinalNodes(level: number, options: { areaId?: string; projectId?: string; parentSkillId?: string }): Promise<void>;
  recalculateNodeStatuses(level: number, options: { areaId?: string; projectId?: string; parentSkillId?: string }): Promise<void>;
  recalculateNodeStatusesAfterReorder(level: number, options: { areaId?: string; projectId?: string; parentSkillId?: string }): Promise<void>;
  recalculateYCoordinates(options: { areaId?: string; projectId?: string; parentSkillId?: string }): Promise<void>;
  recalculateAvailableStatus(level: number, options: { areaId?: string; projectId?: string; parentSkillId?: string; excludeSkillId?: string }): Promise<void>;
  consolidateLevelPositions(level: number, options: { areaId?: string; projectId?: string; parentSkillId?: string }): Promise<void>;
  generateLevelWithSkills(areaId: string, level: number, startY: number): Promise<{ updatedArea: Area; createdSkills: Skill[] }>;
  generateProjectLevelWithSkills(projectId: string, level: number, startY: number): Promise<{ updatedProject: Project; createdSkills: Skill[] }>;

  // Sub-skills
  getSubSkills(parentSkillId: string): Promise<Skill[]>;
  countSubSkillsInLevel(parentSkillId: string, level: number): Promise<number>;
  generateSubSkillLevel(parentSkillId: string, level: number, startY: number): Promise<{ parentSkill: Skill; createdSkills: Skill[] }>;

  // Projects
  getProjects(userId: string): Promise<Project[]>;
  getArchivedProjects(userId: string): Promise<Project[]>;
  getProject(id: string): Promise<Project | undefined>;
  createProject(project: InsertProject): Promise<Project>;
  updateProject(id: string, project: Partial<InsertProject>): Promise<Project | undefined>;
  addProjectXp(projectId: string, delta: number): Promise<Project | undefined>;
  activateDueUpcomingProjects(userId: string): Promise<void>;
  deleteProject(id: string): Promise<void>;
  archiveProject(id: string): Promise<Project | undefined>;
  unarchiveProject(id: string): Promise<Project | undefined>;

  // Journal - Characters
  getJournalCharacters(userId: string): Promise<JournalCharacter[]>;
  getJournalCharacter(id: string): Promise<JournalCharacter | undefined>;
  createJournalCharacter(character: InsertJournalCharacter): Promise<JournalCharacter>;
  updateJournalCharacter(id: string, character: Partial<InsertJournalCharacter>): Promise<JournalCharacter | undefined>;
  deleteJournalCharacter(id: string): Promise<void>;

  // Journal - Places
  getJournalPlaces(userId: string): Promise<JournalPlace[]>;
  getJournalPlace(id: string): Promise<JournalPlace | undefined>;
  createJournalPlace(place: InsertJournalPlace): Promise<JournalPlace>;
  updateJournalPlace(id: string, place: Partial<InsertJournalPlace>): Promise<JournalPlace | undefined>;
  deleteJournalPlace(id: string): Promise<void>;

  // Journal - Shadows
  getJournalShadows(userId: string): Promise<JournalShadow[]>;
  getJournalShadow(id: string): Promise<JournalShadow | undefined>;
  createJournalShadow(shadow: InsertJournalShadow): Promise<JournalShadow>;
  updateJournalShadow(id: string, shadow: Partial<InsertJournalShadow>): Promise<JournalShadow | undefined>;
  deleteJournalShadow(id: string): Promise<void>;

  // Journal - Shadow pages
  getJournalShadowPages(shadowId: string): Promise<JournalShadowPage[]>;
  getJournalShadowPage(id: string): Promise<JournalShadowPage | undefined>;
  createJournalShadowPage(page: InsertJournalShadowPage): Promise<JournalShadowPage>;
  updateJournalShadowPage(id: string, page: Partial<InsertJournalShadowPage>): Promise<JournalShadowPage | undefined>;
  deleteJournalShadowPage(id: string): Promise<void>;

  // Profile - Values
  getProfileValues(userId: string): Promise<ProfileValue[]>;
  getProfileValue(id: string): Promise<ProfileValue | undefined>;
  createProfileValue(value: InsertProfileValue): Promise<ProfileValue>;
  updateProfileValue(id: string, value: Partial<InsertProfileValue>): Promise<ProfileValue | undefined>;
  deleteProfileValue(id: string): Promise<void>;

  // Profile - Likes
  getProfileLikes(userId: string): Promise<ProfileLike[]>;
  getProfileLike(id: string): Promise<ProfileLike | undefined>;
  createProfileLike(like: InsertProfileLike): Promise<ProfileLike>;
  updateProfileLike(id: string, like: Partial<InsertProfileLike>): Promise<ProfileLike | undefined>;
  deleteProfileLike(id: string): Promise<void>;

  // Profile - Missions
  getProfileMissions(userId: string): Promise<ProfileMission[]>;
  getProfileMissionEntry(id: string): Promise<ProfileMission | undefined>;
  createProfileMission(mission: InsertProfileMission): Promise<ProfileMission>;
  updateProfileMission(id: string, mission: Partial<InsertProfileMission>): Promise<ProfileMission | undefined>;
  deleteProfileMission(id: string): Promise<void>;

  // Profile - Experiences
  getProfileExperiences(userId: string): Promise<ProfileExperience[]>;
  getProfileExperience(id: string): Promise<ProfileExperience | undefined>;
  createProfileExperience(experience: InsertProfileExperience): Promise<ProfileExperience>;
  updateProfileExperience(id: string, experience: Partial<InsertProfileExperience>): Promise<ProfileExperience | undefined>;
  deleteProfileExperience(id: string): Promise<void>;
  getProfileExperiencesBySource(userId: string, type: "area" | "project", sourceId: string): Promise<ProfileExperience[]>;

  // Profile - Contributions
  getProfileContributions(userId: string): Promise<ProfileContribution[]>;
  getProfileContribution(id: string): Promise<ProfileContribution | undefined>;
  createProfileContribution(contribution: InsertProfileContribution): Promise<ProfileContribution>;
  updateProfileContribution(id: string, contribution: Partial<InsertProfileContribution>): Promise<ProfileContribution | undefined>;
  deleteProfileContribution(id: string): Promise<void>;
  getProfileContributionsBySource(userId: string, type: "area" | "project", sourceId: string): Promise<ProfileContribution[]>;

  // Source Descriptions
  getSourceDescriptions(userId: string, type: "area" | "project", sourceId: string): Promise<SourceDescription[]>;
  createSourceDescription(entry: InsertSourceDescription): Promise<SourceDescription>;
  updateSourceDescription(id: string, entry: Partial<InsertSourceDescription>): Promise<SourceDescription | undefined>;
  deleteSourceDescription(id: string): Promise<void>;

  // Source Growth
  getSourceGrowth(userId: string, type: "area" | "project", sourceId: string): Promise<SourceGrowth[]>;
  createSourceGrowth(entry: InsertSourceGrowth): Promise<SourceGrowth>;
  updateSourceGrowth(id: string, entry: Partial<InsertSourceGrowth>): Promise<SourceGrowth | undefined>;
  deleteSourceGrowth(id: string): Promise<void>;
  getSourceObjectives(userId: string, type: "area" | "project", sourceId: string): Promise<SourceObjective[]>;
  createSourceObjective(entry: InsertSourceObjective): Promise<SourceObjective>;
  updateSourceObjective(id: string, entry: Partial<InsertSourceObjective>): Promise<SourceObjective | undefined>;
  deleteSourceObjective(id: string): Promise<void>;
  getSourceBeliefs(userId: string, type: "area" | "project", sourceId: string): Promise<SourceBelief[]>;
  createSourceBelief(entry: InsertSourceBelief): Promise<SourceBelief>;
  updateSourceBelief(id: string, entry: Partial<InsertSourceBelief>): Promise<SourceBelief | undefined>;
  deleteSourceBelief(id: string): Promise<void>;
  getSourceVision(userId: string, type: "area" | "project", sourceId: string): Promise<SourceVision[]>;
  createSourceVision(entry: InsertSourceVision): Promise<SourceVision>;
  updateSourceVision(id: string, entry: Partial<InsertSourceVision>): Promise<SourceVision | undefined>;
  deleteSourceVision(id: string): Promise<void>;

  getSourcePowers(userId: string, type: "area" | "project", sourceId: string): Promise<SourcePowers[]>;
  getUnassignedSourcePowers(userId: string): Promise<SourcePowers[]>;
  createSourcePower(entry: InsertSourcePowers): Promise<SourcePowers>;
  updateSourcePower(id: string, entry: Partial<InsertSourcePowers>): Promise<SourcePowers | undefined>;
  deleteSourcePower(id: string): Promise<void>;

  getSourceBugs(userId: string, type: "area" | "project", sourceId: string): Promise<Array<SourceBug & { registros: SourceBugRecord[] }>>;
  getSourceBug(id: string): Promise<SourceBug | undefined>;
  getSourceBugRecord(id: string): Promise<SourceBugRecord | undefined>;
  createSourceBug(entry: InsertSourceBug): Promise<SourceBug>;
  updateSourceBug(id: string, entry: Partial<InsertSourceBug>): Promise<SourceBug | undefined>;
  deleteSourceBug(id: string): Promise<void>;
  createSourceBugRecord(entry: InsertSourceBugRecord): Promise<SourceBugRecord>;
  updateSourceBugRecord(id: string, entry: Partial<InsertSourceBugRecord>): Promise<SourceBugRecord | undefined>;
  deleteSourceBugRecord(id: string): Promise<void>;

  // Node Errors (tab "Errores" del nodo)
  getAllNodeErrors(userId: string): Promise<NodeError[]>;
  getNodeErrors(userId: string, skillId: string, scope?: { areaId?: string; projectId?: string }): Promise<NodeError[]>;
  getNodeError(id: string): Promise<NodeError | undefined>;
  createNodeError(entry: InsertNodeError): Promise<NodeError>;
  updateNodeError(id: string, entry: Partial<InsertNodeError>): Promise<NodeError | undefined>;
  deleteNodeError(id: string): Promise<void>;
  createNodeErrorRecord(errorId: string, delta: 10 | -10, userId?: string | null, estrategia?: string | null, disparador?: string | null): Promise<{ record: NodeErrorRecord; pointsBefore: number; pointsAfter: number }>;
  // Bugs y errores son lo mismo: al confirmar un error se crea (1:1) el bug de su área/proyecto.
  ensureNodeErrorBug(nodeErrorId: string, overrides?: NodeErrorBugOverrides): Promise<string | null>;
  // Un error cargado en el Journal (source_bug kind "error") también existe como error de nodo
  // del área/quest (para elegirlo desde un nodo o el feedback). Idempotente.
  ensureBugNodeError(bugId: string): Promise<void>;
  // Nombre / estrategias / disparadores iguales en el error de nodo y su bug.
  syncBugToNodeErrors(bug: SourceBug): Promise<void>;
  syncNodeErrorToBug(err: NodeError): Promise<void>;
  deleteNodeErrorsOfBug(bugId: string): Promise<void>;
  // Une los errores que ya existían (una vez al arrancar): todos quedan en el Journal.
  linkAllErrors(): Promise<void>;
  // Agrega valores a source_bugs.disparadores / .estrategias sin duplicar (para poblar los
  // desplegables del formulario de registro del bug con lo cargado desde el nodo).
  appendSourceBugListItems(bugId: string, field: "disparadores" | "estrategias", items: string[]): Promise<void>;

  // Profile - About Entries
  getProfileAboutEntries(userId: string): Promise<ProfileAboutEntry[]>;
  getProfileAboutEntry(id: string): Promise<ProfileAboutEntry | undefined>;
  createProfileAboutEntry(entry: InsertProfileAboutEntry): Promise<ProfileAboutEntry>;
  updateProfileAboutEntry(id: string, entry: Partial<InsertProfileAboutEntry>): Promise<ProfileAboutEntry | undefined>;
  deleteProfileAboutEntry(id: string): Promise<void>;

  // Profile - Concepts
  getProfileConcepts(userId: string): Promise<ProfileConcept[]>;
  getProfileConcept(id: string): Promise<ProfileConcept | undefined>;
  createProfileConcept(entry: InsertProfileConcept): Promise<ProfileConcept>;
  updateProfileConcept(id: string, entry: Partial<InsertProfileConcept>): Promise<ProfileConcept | undefined>;
  deleteProfileConcept(id: string): Promise<void>;

  // Profile - Limiting Beliefs
  getProfileLimitingBeliefs(userId: string): Promise<ProfileLimitingBelief[]>;
  getProfileLimitingBelief(id: string): Promise<ProfileLimitingBelief | undefined>;
  createProfileLimitingBelief(entry: InsertProfileLimitingBelief): Promise<ProfileLimitingBelief>;
  updateProfileLimitingBelief(id: string, entry: Partial<InsertProfileLimitingBelief>): Promise<ProfileLimitingBelief | undefined>;
  deleteProfileLimitingBelief(id: string): Promise<void>;

  // Journal - Learnings
  getJournalLearnings(userId: string): Promise<JournalLearning[]>;
  createJournalLearning(learning: InsertJournalLearning): Promise<JournalLearning>;
  updateJournalLearning(id: string, data: Partial<InsertJournalLearning>): Promise<JournalLearning | undefined>;
  deleteJournalLearning(id: string): Promise<void>;
  getJournalStrategies(userId: string): Promise<JournalStrategy[]>;
  createJournalStrategy(strategy: InsertJournalStrategy): Promise<JournalStrategy>;
  updateJournalStrategy(id: string, data: Partial<InsertJournalStrategy>): Promise<JournalStrategy | undefined>;
  deleteJournalStrategy(id: string): Promise<void>;
  getJournalDiscoveries(userId: string): Promise<JournalDiscovery[]>;
  createJournalDiscovery(discovery: InsertJournalDiscovery): Promise<JournalDiscovery>;
  updateJournalDiscovery(id: string, data: Partial<InsertJournalDiscovery>): Promise<JournalDiscovery | undefined>;
  deleteJournalDiscovery(id: string): Promise<void>;
  getJournalStruggles(userId: string): Promise<JournalStruggle[]>;
  getJournalStruggle(id: string): Promise<JournalStruggle | undefined>;
  createJournalStruggle(struggle: InsertJournalStruggle & { status?: JournalStruggle["status"]; history?: JournalStruggle["history"] }): Promise<JournalStruggle>;
  updateJournalStruggle(id: string, data: Partial<Omit<JournalStruggle, "id" | "userId" | "createdAt">>): Promise<JournalStruggle | undefined>;
  deleteJournalStruggle(id: string): Promise<void>;
  getJournalQuestions(userId: string): Promise<JournalQuestion[]>;
  createJournalQuestion(question: InsertJournalQuestion): Promise<JournalQuestion>;
  updateJournalQuestion(id: string, data: Partial<InsertJournalQuestion>): Promise<JournalQuestion | undefined>;
  deleteJournalQuestion(id: string): Promise<void>;

  // Journal - Tools
  getJournalTools(userId: string): Promise<JournalTool[]>;
  createJournalTool(tool: InsertJournalTool): Promise<JournalTool>;
  updateJournalTool(id: string, data: Partial<InsertJournalTool>): Promise<JournalTool | undefined>;
  deleteJournalTool(id: string): Promise<void>;

  // Journal - Thoughts
  getJournalThoughts(userId: string): Promise<JournalThought[]>;
  createJournalThought(thought: InsertJournalThought): Promise<JournalThought>;
  updateJournalThought(id: string, data: Partial<InsertJournalThought>): Promise<JournalThought | undefined>;
  deleteJournalThought(id: string): Promise<void>;

  // User Skills Progress
  getUserSkillsProgress(userId: string): Promise<Array<{ skillName: string; currentXp: number; level: number }>>;
  upsertUserSkillsProgress(data: InsertUserSkillsProgress, userId: string): Promise<{ skillName: string; currentXp: number; level: number }>;

  // Global Skills (for XP tracking with areas/projects)
  getGlobalSkills(userId: string): Promise<GlobalSkill[]>;
  getGlobalSkillsByArea(userId: string, areaId: string): Promise<GlobalSkill[]>;
  getGlobalSkillsByProject(userId: string, projectId: string): Promise<GlobalSkill[]>;
  getGlobalSkill(id: string): Promise<GlobalSkill | undefined>;
  createGlobalSkill(skill: InsertGlobalSkill): Promise<GlobalSkill>;
  updateGlobalSkill(id: string, skill: Partial<InsertGlobalSkill>): Promise<GlobalSkill | undefined>;
  addXpToGlobalSkill(id: string, xpAmount: number): Promise<GlobalSkill | undefined>;
  deleteGlobalSkill(id: string): Promise<void>;

  // Habits
  getHabits(userId: string): Promise<Habit[]>;
  getHabit(id: string): Promise<Habit | undefined>;
  createHabit(habit: InsertHabit): Promise<Habit>;
  updateHabit(id: string, habit: Partial<InsertHabit>): Promise<Habit | undefined>;
  deleteHabit(id: string): Promise<void>;
  
  // Habit Records
  getHabitRecords(habitId: string, startDate: string, endDate: string): Promise<HabitRecord[]>;
  getHabitRecordByDate(habitId: string, date: string): Promise<HabitRecord | undefined>;
  upsertHabitRecord(habitId: string, userId: string, date: string, completed: 0 | 1): Promise<HabitRecord>;
  deleteHabitRecord(id: string): Promise<void>;

  // Space-Repetition Practices
  getSpaceRepetitionPractices(userId: string): Promise<SpaceRepetitionPractice[]>;
  getSpaceRepetitionPractice(id: string): Promise<SpaceRepetitionPractice | undefined>;
  createSpaceRepetitionPractice(practice: InsertSpaceRepetitionPractice & { userId: string }): Promise<SpaceRepetitionPractice>;
  updateSpaceRepetitionPractice(id: string, practice: Partial<InsertSpaceRepetitionPractice>): Promise<SpaceRepetitionPractice | undefined>;
  deleteSpaceRepetitionPractice(id: string): Promise<void>;

  // Meal Tracker (Mi Día)
  getMealTrackerDay(userId: string, date: string): Promise<MealTrackerDay | undefined>;
  getMealTrackerDaysInRange(userId: string, startDate: string, endDate: string): Promise<MealTrackerDay[]>;
  upsertMealTrackerDay(userId: string, date: string, data: Partial<Pick<InsertMealTrackerDay, "meals" | "regCelebrated" | "celebrated">>): Promise<MealTrackerDay>;
  getMealTrackerCustomOptions(userId: string): Promise<MealTrackerCustomOption[]>;
  createMealTrackerCustomOption(option: InsertMealTrackerCustomOption & { userId: string }): Promise<MealTrackerCustomOption>;
  deleteMealTrackerCustomOption(userId: string, mealKind: string, categoryKey: string, name: string): Promise<void>;
  getMealTrackerDishes(userId: string): Promise<MealTrackerDish[]>;
  createMealTrackerDish(dish: InsertMealTrackerDish & { userId: string }): Promise<MealTrackerDish>;
  deleteMealTrackerDish(userId: string, id: string): Promise<void>;
  getMealTrackerMeta(userId: string): Promise<MealTrackerMeta | undefined>;
  upsertMealTrackerMeta(userId: string, data: { streak: number; lastCompleteDate: string }): Promise<MealTrackerMeta>;

  // Book Reading Tracker
  getBooks(userId: string): Promise<Book[]>;
  getBook(id: string): Promise<Book | undefined>;
  createBook(book: InsertBook & { userId: string }): Promise<Book>;
  updateBook(id: string, book: Partial<InsertBook>): Promise<Book | undefined>;
  deleteBook(id: string): Promise<void>;
  
  // Book Reading Sessions
  getBookSessions(bookId: string): Promise<BookReadingSession[]>;
  getBookSessionsByDate(bookId: string, date: string): Promise<BookReadingSession[]>;
  createBookSession(session: InsertBookReadingSession): Promise<BookReadingSession>;
  deleteBookSession(id: string): Promise<void>;

  // Biblioteca (book wishlist)
  getBookWishlist(userId: string): Promise<BookWishlistItem[]>;
  getBookWishlistItem(id: string): Promise<BookWishlistItem | undefined>;
  createBookWishlistItem(item: InsertBookWishlistItem & { userId: string }): Promise<BookWishlistItem>;
  updateBookWishlistItem(id: string, item: Partial<InsertBookWishlistItem>): Promise<BookWishlistItem | undefined>;
  deleteBookWishlistItem(id: string): Promise<void>;

  // Financial Goals Tracker
  getFinancialGoals(userId: string): Promise<FinancialGoal[]>;
  getFinancialGoal(id: string): Promise<FinancialGoal | undefined>;
  createFinancialGoal(goal: InsertFinancialGoal & { userId: string }): Promise<FinancialGoal>;
  updateFinancialGoal(id: string, goal: Partial<InsertFinancialGoal>): Promise<FinancialGoal | undefined>;
  deleteFinancialGoal(id: string): Promise<void>;

  // Budget Quarters (Presupuesto)
  getBudgetQuarters(userId: string): Promise<BudgetQuarter[]>;
  getBudgetQuarter(id: string): Promise<BudgetQuarter | undefined>;
  createBudgetQuarter(quarter: InsertBudgetQuarter & { userId: string }): Promise<BudgetQuarter>;
  updateBudgetQuarter(id: string, quarter: Partial<InsertBudgetQuarter>): Promise<BudgetQuarter | undefined>;
  deleteBudgetQuarter(id: string): Promise<void>;

  // Budget Categories (Presupuesto por categorías)
  getBudgetCategories(userId: string): Promise<BudgetCategory[]>;
  getBudgetCategory(id: string): Promise<BudgetCategory | undefined>;
  createBudgetCategory(category: InsertBudgetCategory & { userId: string }): Promise<BudgetCategory>;
  updateBudgetCategory(id: string, category: Partial<InsertBudgetCategory>): Promise<BudgetCategory | undefined>;
  deleteBudgetCategory(id: string): Promise<void>;
  getIncomeSources(userId: string): Promise<IncomeSource[]>;
  getIncomeSource(id: string): Promise<IncomeSource | undefined>;
  createIncomeSource(source: InsertIncomeSource & { userId: string }): Promise<IncomeSource>;
  updateIncomeSource(id: string, source: Partial<InsertIncomeSource>): Promise<IncomeSource | undefined>;
  deleteIncomeSource(id: string): Promise<void>;

  // Dollar Rates (cotización del dólar por mes)
  getDollarRates(userId: string): Promise<DollarRate[]>;
  getDollarRate(id: string): Promise<DollarRate | undefined>;
  createDollarRate(rate: InsertDollarRate & { userId: string }): Promise<DollarRate>;
  updateDollarRate(id: string, rate: Partial<InsertDollarRate>): Promise<DollarRate | undefined>;

  // Personal Incomes (ingresos personales)
  getPersonalIncomes(userId: string): Promise<PersonalIncome[]>;
  getPersonalIncome(id: string): Promise<PersonalIncome | undefined>;
  createPersonalIncome(income: InsertPersonalIncome & { userId: string }): Promise<PersonalIncome>;
  updatePersonalIncome(id: string, income: Partial<InsertPersonalIncome>): Promise<PersonalIncome | undefined>;
  deletePersonalIncome(id: string): Promise<void>;

  // Saving Missions (estrategias de ahorro)
  getSavingMissions(userId: string): Promise<SavingMission[]>;
  getSavingMission(id: string): Promise<SavingMission | undefined>;
  createSavingMission(mission: InsertSavingMission & { userId: string }): Promise<SavingMission>;
  updateSavingMission(id: string, mission: Partial<InsertSavingMission>): Promise<SavingMission | undefined>;
  deleteSavingMission(id: string): Promise<void>;

  // Preguntas (question problems + chained items)
  getQuestionProblems(userId: string): Promise<QuestionProblemWithItems[]>;
  getQuestionProblem(id: string): Promise<QuestionProblem | undefined>;
  createQuestionProblem(problem: InsertQuestionProblem & { userId: string }): Promise<QuestionProblem>;
  updateQuestionProblem(id: string, patch: Partial<Pick<QuestionProblem, "text" | "goal" | "foundAt">>): Promise<QuestionProblem | undefined>;
  deleteQuestionProblem(id: string): Promise<void>;
  getQuestionItem(id: string): Promise<QuestionItem | undefined>;
  createQuestionItem(item: InsertQuestionItem & { userId: string }): Promise<QuestionItem>;
  updateQuestionItem(id: string, patch: Partial<Pick<InsertQuestionItem, "question" | "answer" | "action">>): Promise<QuestionItem | undefined>;
  deleteQuestionItem(id: string): Promise<void>;

  // Rewiring Trackers
  getRewiringTrackers(userId: string): Promise<RewiringTracker[]>;
  getRewiringTracker(id: string): Promise<RewiringTracker | undefined>;
  getRewiringTrackerRecords(trackerId: string): Promise<RewiringTrackerRecord[]>;
  createRewiringTracker(tracker: InsertRewiringTracker & { userId: string; id?: string; history?: Array<{ timestamp: string | Date }> }): Promise<RewiringTracker>;
  updateRewiringTracker(id: string, tracker: Partial<InsertRewiringTracker>): Promise<RewiringTracker | undefined>;
  deleteRewiringTracker(id: string): Promise<void>;
  recordRewiringTrackerAction(trackerId: string, userId: string, date: string): Promise<{ tracker: RewiringTracker; record: RewiringTrackerRecord }>;
  archiveRewiringTracker(id: string): Promise<RewiringTracker | undefined>;

  // Evidence Board (Diario de pistas)
  getEvidenceBoard(userId: string): Promise<EvidenceBoardRow | undefined>;
  upsertEvidenceBoard(userId: string, state: unknown): Promise<EvidenceBoardRow>;

  // Objetivos (corto / mediano / largo plazo)
  getAllLifeGoals(userId: string): Promise<LifeGoalsRow[]>;
  getLifeGoals(userId: string, sourceType: "area" | "project", sourceId: string): Promise<LifeGoalsRow | undefined>;
  upsertLifeGoals(userId: string, sourceType: "area" | "project", sourceId: string, data: { shortTerm: LifeGoalItem[]; mediumTerm: LifeGoalItem[]; longTerm: LifeGoalItem[]; completed: CompletedLifeGoal[] }): Promise<LifeGoalsRow>;
}

// ¿El nivel anterior a `level` ya está completo (todos sus nodos confirmados)? Solo así un
// nivel se puede desbloquear: crear o volver a abrir un nivel desde el Skill Designer
// ("agregar nivel") o al crear la quest NO es subir de nivel. El nivel 1 no tiene anterior.
export async function isPreviousLevelCompleted(
  level: number,
  parent: { areaId?: string; projectId?: string },
): Promise<boolean> {
  if (level <= 1) return true;
  const prev = await db.select({ status: skills.status }).from(skills).where(and(
    eq(skills.level, level - 1),
    isNull(skills.parentSkillId),
    parent.areaId ? eq(skills.areaId, parent.areaId) : eq(skills.projectId, parent.projectId!),
  ));
  return prev.length > 0 && prev.every(s => s.status === "mastered");
}

export class DbStorage implements IStorage {
  // Users
  async createUser(username: string, password: string): Promise<User> {
    const { default: bcrypt } = await import("bcryptjs");
    const id = randomUUID();
    const hashedPassword = await bcrypt.hash(password, 10);
    const result = await db.insert(users).values({ id, username, password: hashedPassword }).returning();
    return result[0];
  }

  async getUserByUsername(username: string): Promise<User | undefined> {
    const result = await db.select().from(users).where(eq(users.username, username));
    return result[0];
  }

  async verifyUserPassword(username: string, password: string): Promise<User | undefined> {
    const { default: bcrypt } = await import("bcryptjs");
    const user = await this.getUserByUsername(username);
    if (!user) return undefined;
    if (!user.password) return undefined;
    
    const isPasswordValid = await bcrypt.compare(password, user.password);
    return isPasswordValid ? user : undefined;
  }

  async setUserPassword(userId: string, password: string): Promise<User | undefined> {
    const { default: bcrypt } = await import("bcryptjs");
    const hashedPassword = await bcrypt.hash(password, 10);
    const result = await db
      .update(users)
      .set({ password: hashedPassword })
      .where(eq(users.id, userId))
      .returning();
    return result[0];
  }

  async getUserById(id: string): Promise<User | undefined> {
    const result = await db.select().from(users).where(eq(users.id, id));
    return result[0];
  }

  async updateUserProfile(userId: string, profile: { profileMission?: string; profileValues?: string; profileLikes?: string; profileAbout?: string }): Promise<User | undefined> {
    const result = await db.update(users).set(profile).where(eq(users.id, userId)).returning();
    return result[0];
  }

  async updateUserTrackerOrder(userId: string, order: string[]): Promise<User | undefined> {
    const result = await db.update(users).set({ trackerOrder: order }).where(eq(users.id, userId)).returning();
    return result[0];
  }

  async updateUserRadarMaps(userId: string, data: Record<string, unknown>): Promise<User | undefined> {
    const result = await db.update(users).set({ radarMaps: data }).where(eq(users.id, userId)).returning();
    return result[0];
  }

  // Sessions
  async createSession(userId: string, expiresAt: Date): Promise<Session> {
    const id = randomUUID();
    const result = await db.insert(sessions).values({ id, userId, expiresAt }).returning();
    return result[0];
  }

  async getSession(id: string): Promise<Session | undefined> {
    const result = await db.select().from(sessions).where(eq(sessions.id, id));
    return result[0];
  }

  async deleteSession(id: string): Promise<void> {
    await db.delete(sessions).where(eq(sessions.id, id));
  }

  async deleteExpiredSessions(): Promise<void> {
    const { lt } = await import("drizzle-orm");
    await db.delete(sessions).where(lt(sessions.expiresAt, new Date()));
  }

  // Areas
  async getAreas(userId: string): Promise<Area[]> {
    return await db.select().from(areas).where(
      and(eq(areas.userId, userId), eq(areas.archived, 0))
    );
  }

  async getArchivedAreas(userId: string): Promise<Area[]> {
    return await db.select().from(areas).where(
      and(eq(areas.userId, userId), eq(areas.archived, 1))
    );
  }

  async getArea(id: string): Promise<Area | undefined> {
    const result = await db.select().from(areas).where(eq(areas.id, id));
    return result[0];
  }

  async createArea(area: InsertArea): Promise<Area> {
    const insertData: typeof areas.$inferInsert = {
      id: area.id,
      userId: area.userId,
      name: area.name,
      icon: area.icon,
      color: area.color,
      description: area.description,
      unlockedLevel: area.unlockedLevel,
      nextLevelToAssign: area.nextLevelToAssign,
      levelSubtitles: area.levelSubtitles as Record<string, string>,
      levelSubtitleDescriptions: area.levelSubtitleDescriptions as Record<string, string>,
      archived: (area.archived ?? 0) as 0 | 1,
      currentXp: area.currentXp ?? 0,
      upcoming: (area.upcoming ?? 0) as 0 | 1,
      scheduledUnlockAt: area.scheduledUnlockAt ? new Date(area.scheduledUnlockAt as any) : null,
    };
    const result = await db.insert(areas).values(insertData).returning();
    return result[0];
  }

  async updateArea(id: string, area: Partial<InsertArea>): Promise<Area | undefined> {
    const updateData: Record<string, unknown> = {};
    if (area.name !== undefined) updateData.name = area.name;
    if (area.icon !== undefined) updateData.icon = area.icon;
    if (area.color !== undefined) updateData.color = area.color;
    if (area.description !== undefined) updateData.description = area.description;
    if (area.unlockedLevel !== undefined) updateData.unlockedLevel = area.unlockedLevel;
    if (area.nextLevelToAssign !== undefined) updateData.nextLevelToAssign = area.nextLevelToAssign;
    if (area.levelSubtitles !== undefined) updateData.levelSubtitles = area.levelSubtitles as Record<string, string>;
    if (area.levelSubtitleDescriptions !== undefined) updateData.levelSubtitleDescriptions = area.levelSubtitleDescriptions as Record<string, string>;
    if (area.archived !== undefined) updateData.archived = area.archived as 0 | 1;
    if (area.endOfAreaLevel !== undefined) updateData.endOfAreaLevel = area.endOfAreaLevel;
    if (area.milestoneLevels !== undefined) updateData.milestoneLevels = area.milestoneLevels as number[];
    if (area.milestoneTitles !== undefined) updateData.milestoneTitles = area.milestoneTitles as Record<string, string>;
    if (area.currentXp !== undefined) updateData.currentXp = area.currentXp;
    if (area.upcoming !== undefined) updateData.upcoming = area.upcoming as 0 | 1;
    if (area.scheduledUnlockAt !== undefined) {
      updateData.scheduledUnlockAt = area.scheduledUnlockAt ? new Date(area.scheduledUnlockAt as any) : null;
    }

    const result = await db.update(areas).set(updateData).where(eq(areas.id, id)).returning();
    return result[0];
  }

  // Activate any "Próximos" areas whose scheduled unlock moment has passed.
  async activateDueUpcomingAreas(userId: string): Promise<void> {
    await db
      .update(areas)
      .set({ upcoming: 0 as 0 | 1, scheduledUnlockAt: null })
      .where(and(eq(areas.userId, userId), eq(areas.upcoming, 1), lte(areas.scheduledUnlockAt, new Date())));
  }

  async addAreaXp(areaId: string, delta: number): Promise<Area | undefined> {
    const result = await db
      .update(areas)
      .set({ currentXp: sql`${areas.currentXp} + ${delta}` })
      .where(eq(areas.id, areaId))
      .returning();
    return result[0];
  }

  async initializeAreaXpFromMastered(): Promise<void> {
    const allAreas = await db.select().from(areas);
    for (const area of allAreas) {
      if (area.currentXp === 0) {
        const masteredCount = await db
          .select({ count: sql<number>`count(*)` })
          .from(skills)
          .where(and(eq(skills.areaId, area.id), eq(skills.status, "mastered")));
        const count = Number(masteredCount[0]?.count ?? 0);
        if (count > 0) {
          await db.update(areas).set({ currentXp: count }).where(eq(areas.id, area.id));
        }
      }
    }

    const allProjects = await db.select().from(projects);
    for (const project of allProjects) {
      if (project.currentXp === 0) {
        const masteredCount = await db
          .select({ count: sql<number>`count(*)` })
          .from(skills)
          .where(and(eq(skills.projectId, project.id), eq(skills.status, "mastered")));
        const count = Number(masteredCount[0]?.count ?? 0);
        if (count > 0) {
          await db.update(projects).set({ currentXp: count }).where(eq(projects.id, project.id));
        }
      }
    }
  }

  async deleteArea(id: string): Promise<void> {
    await db.delete(areas).where(eq(areas.id, id));
  }

  async archiveArea(id: string): Promise<Area | undefined> {
    const result = await db.update(areas).set({ archived: 1 as 0 | 1 }).where(eq(areas.id, id)).returning();
    return result[0];
  }

  async unarchiveArea(id: string): Promise<Area | undefined> {
    const result = await db.update(areas).set({ archived: 0 as 0 | 1 }).where(eq(areas.id, id)).returning();
    return result[0];
  }

  async markAreaSkillsCompletionStar(areaId: string): Promise<void> {
    await db.update(skills).set({ hasCompletionStar: 1 as 0 | 1 }).where(eq(skills.areaId, areaId));
  }

  // Skills
  async getSkills(areaId: string): Promise<Skill[]> {
    return await db.select().from(skills).where(eq(skills.areaId, areaId)).orderBy(asc(skills.level), asc(skills.y));
  }

  async getProjectSkills(projectId: string): Promise<Skill[]> {
    return await db.select().from(skills).where(eq(skills.projectId, projectId)).orderBy(asc(skills.level), asc(skills.y));
  }

  // Every skill id reachable from an area/quest's top-level skills, including sub-skill trees
  // at any depth. Sub-skills don't carry their own areaId/projectId (only parentSkillId), so
  // this walks that chain level by level starting from the top-level skills that DO carry it.
  // Used to scope journal counts (e.g. learnings) to "this area/quest" so that something
  // logged against a node inside a sub-skill tree still counts toward its owning area/quest.
  async getAllSkillIdsInScope(scope: { areaId?: string; projectId?: string }): Promise<string[]> {
    const topLevel = scope.areaId
      ? await db.select({ id: skills.id }).from(skills).where(eq(skills.areaId, scope.areaId))
      : scope.projectId
        ? await db.select({ id: skills.id }).from(skills).where(eq(skills.projectId, scope.projectId))
        : [];

    const allIds = topLevel.map(s => s.id);
    let frontier = allIds;
    while (frontier.length > 0) {
      const children = await db.select({ id: skills.id }).from(skills).where(inArray(skills.parentSkillId, frontier));
      if (children.length === 0) break;
      const childIds = children.map(c => c.id);
      allIds.push(...childIds);
      frontier = childIds;
    }
    return allIds;
  }

  // Sub-nodos (a cualquier profundidad) de las áreas/quests del usuario que tienen fecha
  // planeada o que ya se completaron: el front solo tiene cargados los nodos de primer nivel,
  // así que sin esto los sub-nodos nunca aparecían en "Hoy" ni en el calendario de actividades.
  // parentName = título del nodo padre directo.
  async getDatedSubSkills(userId: string): Promise<{ id: string; title: string; status: string; plannedDate: string | null; plannedDuration: number | null; plannedDeadline: string | null; plannedStartTime: string | null; completedAt: Date | null; parentName: string; parentSkillId: string; parentPlannedDate: string | null }[]> {
    const result = await pool.query(
      `WITH RECURSIVE tree AS (
         SELECT s.id FROM skills s
         LEFT JOIN areas a ON s.area_id = a.id
         LEFT JOIN projects p ON s.project_id = p.id
         WHERE s.parent_skill_id IS NULL AND (a.user_id = $1 OR p.user_id = $1)
         UNION ALL
         SELECT c.id FROM skills c JOIN tree t ON c.parent_skill_id = t.id
       )
       SELECT s.id, s.title, s.status, s.planned_date, s.planned_duration, s.planned_deadline, s.planned_start_time, s.completed_at, parent.title AS parent_name,
              s.parent_skill_id, parent.planned_date AS parent_planned_date
       FROM skills s
       JOIN tree t ON s.id = t.id
       JOIN skills parent ON parent.id = s.parent_skill_id
       WHERE s.planned_date IS NOT NULL OR s.completed_at IS NOT NULL`,
      [userId]
    );
    return result.rows.map((r: any) => ({
      id: r.id,
      title: r.title,
      status: r.status,
      plannedDate: r.planned_date,
      plannedDuration: r.planned_duration,
      plannedDeadline: r.planned_deadline,
      plannedStartTime: r.planned_start_time,
      completedAt: r.completed_at,
      parentName: r.parent_name,
      // Para el registro de un día pasado: si el padre se pasó a otro día, sus sub-nodos
      // confirmados ese día se muestran agrupados bajo él (ver TodayProgressModal).
      parentSkillId: r.parent_skill_id,
      parentPlannedDate: r.parent_planned_date,
    }));
  }

  // Área/quest a la que pertenece cada nodo, subiendo por parent_skill_id hasta el nodo raíz
  // (los sub-nodos no siempre tienen area_id/project_id propios, y el front solo tiene
  // cargados los nodos de primer nivel).
  async getSkillRootScopes(skillIds: string[]): Promise<Map<string, { areaId: string | null; projectId: string | null }>> {
    const scopes = new Map<string, { areaId: string | null; projectId: string | null }>();
    if (skillIds.length === 0) return scopes;
    const result = await pool.query(
      `WITH RECURSIVE chain AS (
         SELECT s.id AS start_id, s.id, s.parent_skill_id, s.area_id, s.project_id
         FROM skills s WHERE s.id = ANY($1::varchar[])
         UNION ALL
         SELECT c.start_id, p.id, p.parent_skill_id, p.area_id, p.project_id
         FROM skills p JOIN chain c ON p.id = c.parent_skill_id
       )
       SELECT start_id, area_id, project_id FROM chain WHERE parent_skill_id IS NULL`,
      [skillIds]
    );
    for (const r of result.rows) {
      scopes.set(r.start_id, { areaId: r.area_id, projectId: r.project_id });
    }
    return scopes;
  }

  async getSkill(id: string): Promise<Skill | undefined> {
    const result = await db.select().from(skills).where(eq(skills.id, id));
    return result[0];
  }

  async createSkill(skill: InsertSkill): Promise<Skill> {
    const id = randomUUID();
    // El subárbol de un nodo Reflexión es de nodos Reflexión, salvo que se pida otra cosa.
    const isReflection = skill.isReflection ?? (skill.parentSkillId ? await this.isReflectionSkill(skill.parentSkillId) : 0);
    const insertData: typeof skills.$inferInsert = {
      id,
      areaId: skill.areaId,
      projectId: skill.projectId,
      parentSkillId: skill.parentSkillId,
      title: skill.title,
      description: skill.description,
      status: skill.status,
      x: skill.x,
      y: skill.y,
      dependencies: skill.dependencies as string[],
      manualLock: (skill.manualLock ?? 0) as 0 | 1,
      isFinalNode: (skill.isFinalNode ?? 0) as 0 | 1,
      isSideQuest: (skill.isSideQuest ?? 0) as 0 | 1,
      isReflection: isReflection as 0 | 1,
      level: skill.level,
      levelPosition: skill.levelPosition,
      plannedDate: skill.plannedDate,
      plannedDuration: skill.plannedDuration,
      plannedDeadline: skill.plannedDeadline ?? null,
      plannedStartTime: skill.plannedStartTime ?? null,
    };
    const result = await db.insert(skills).values(insertData).returning();
    return result[0];
  }

  private async isReflectionSkill(skillId: string): Promise<0 | 1> {
    const result = await db.select({ isReflection: skills.isReflection }).from(skills).where(eq(skills.id, skillId));
    return result[0]?.isReflection === 1 ? 1 : 0;
  }

  async updateSkill(id: string, skill: Partial<InsertSkill>): Promise<Skill | undefined> {
    const updateData: Record<string, unknown> = {};
    if (skill.areaId !== undefined) updateData.areaId = skill.areaId;
    if (skill.title !== undefined) updateData.title = skill.title;
    if (skill.action !== undefined) updateData.action = skill.action;
    if (skill.description !== undefined) updateData.description = skill.description;
    if (skill.feedback !== undefined) updateData.feedback = skill.feedback;
    if (skill.status !== undefined) updateData.status = skill.status;
    if (skill.x !== undefined) updateData.x = skill.x;
    if (skill.y !== undefined) updateData.y = skill.y;
    if (skill.dependencies !== undefined) updateData.dependencies = skill.dependencies as string[];
    if (skill.manualLock !== undefined) updateData.manualLock = skill.manualLock as 0 | 1;
    if (skill.isFinalNode !== undefined) updateData.isFinalNode = skill.isFinalNode as 0 | 1;
    if (skill.isSideQuest !== undefined) updateData.isSideQuest = skill.isSideQuest as 0 | 1;
    if (skill.isReflection !== undefined) updateData.isReflection = skill.isReflection as 0 | 1;
    if (skill.reflectionPrompt !== undefined) updateData.reflectionPrompt = skill.reflectionPrompt;
    if (skill.reflectionEntries !== undefined) updateData.reflectionEntries = skill.reflectionEntries as { date: string; time?: string; text: string }[];
    if (skill.level !== undefined) updateData.level = skill.level;
    if (skill.levelPosition !== undefined) updateData.levelPosition = skill.levelPosition;
    if (skill.plannedDate !== undefined) updateData.plannedDate = skill.plannedDate;
    if (skill.plannedDuration !== undefined) updateData.plannedDuration = skill.plannedDuration;
    if (skill.plannedDurationManual !== undefined) updateData.plannedDurationManual = skill.plannedDurationManual;
    if (skill.plannedDeadline !== undefined) updateData.plannedDeadline = skill.plannedDeadline;
    if (skill.plannedStartTime !== undefined) updateData.plannedStartTime = skill.plannedStartTime;
    if (skill.completedAt !== undefined) updateData.completedAt = skill.completedAt;

    const result = await db.update(skills).set(updateData).where(eq(skills.id, id)).returning();
    return result[0];
  }

  async deleteSkill(id: string): Promise<void> {
    await db.delete(skills).where(eq(skills.id, id));
  }

  async countSkillsInLevel(areaId: string, level: number): Promise<number> {
    const result = await db.select().from(skills).where(
      and(eq(skills.areaId, areaId), eq(skills.level, level))
    );
    return result.length;
  }

  async countProjectSkillsInLevel(projectId: string, level: number): Promise<number> {
    const result = await db.select().from(skills).where(
      and(eq(skills.projectId, projectId), eq(skills.level, level))
    );
    return result.length;
  }

  /**
   * Recalculate isFinalNode flag for all skills in a level.
   * isFinalNode is always position-based: the skill with the highest levelPosition gets the flag.
   * All other skills in the level have isFinalNode set to 0.
   */
  async recalculateFinalNodes(
    level: number,
    options: { areaId?: string; projectId?: string; parentSkillId?: string }
  ): Promise<void> {
    const { areaId, projectId, parentSkillId } = options;
    
    // Get all skills in the level
    const levelSkills = await db.select().from(skills).where(
      and(
        eq(skills.level, level),
        areaId ? eq(skills.areaId, areaId) : undefined,
        projectId ? eq(skills.projectId, projectId) : undefined,
        parentSkillId ? eq(skills.parentSkillId, parentSkillId) : undefined
      )
    );

    if (levelSkills.length === 0) return;

    // Find the skill with the highest levelPosition
    const sortedByPosition = [...levelSkills].sort((a, b) => 
      (b.levelPosition || 0) - (a.levelPosition || 0)
    );
    const finalNodeId = sortedByPosition[0].id;

    // Update all skills in the level: set isFinalNode based on position
    for (const skill of levelSkills) {
      const shouldBeFinal = skill.id === finalNodeId ? 1 : 0;
      if (skill.isFinalNode !== shouldBeFinal) {
        await db.update(skills)
          .set({ isFinalNode: shouldBeFinal as 0 | 1 })
          .where(eq(skills.id, skill.id));
      }
    }
  }

  /**
   * Recalculate node statuses for the entire area/project.
   * Rules based on unlockedLevel:
   * - Levels < unlockedLevel: all nodes are "locked" (completed levels)
   * - Level == unlockedLevel: levelPosition 1 is "mastered", first non-mastered is "available"
   * - Levels > unlockedLevel: all nodes are "locked" (future levels)
   */
  async recalculateNodeStatuses(
    level: number,
    options: { areaId?: string; projectId?: string; parentSkillId?: string }
  ): Promise<void> {
    const { areaId, projectId, parentSkillId } = options;

    let unlockedLevel: number;

    // Get unlockedLevel from area or project
    if (areaId) {
      const area = await db.select().from(areas).where(eq(areas.id, areaId)).limit(1);
      if (!area.length) return;
      unlockedLevel = area[0].unlockedLevel || 1;
    } else if (projectId) {
      const project = await db.select().from(projects).where(eq(projects.id, projectId)).limit(1);
      if (!project.length) return;
      unlockedLevel = project[0].unlockedLevel || 1;
    } else {
      return; // Need either areaId or projectId
    }

    // Get all skills in the area/project/parent
    const allSkills = await db.select().from(skills).where(
      and(
        areaId ? eq(skills.areaId, areaId) : undefined,
        projectId ? eq(skills.projectId, projectId) : undefined,
        parentSkillId ? eq(skills.parentSkillId, parentSkillId) : undefined
      )
    );

    if (allSkills.length === 0) return;

    // Group skills by level
    const skillsByLevel = new Map<number, Skill[]>();
    for (const skill of allSkills) {
      const lv = skill.level || 1;
      if (!skillsByLevel.has(lv)) {
        skillsByLevel.set(lv, []);
      }
      skillsByLevel.get(lv)!.push(skill);
    }

    // Process each level according to unlockedLevel
    for (const [lvl, lvlSkills] of skillsByLevel) {
      // Sort by levelPosition
      const sortedByPosition = [...lvlSkills].sort((a, b) => 
        (a.levelPosition || 0) - (b.levelPosition || 0)
      );

      let foundFirstAvailable = false;

      for (const skill of sortedByPosition) {
        let newStatus: "mastered" | "available" | "locked";

        if (lvl < unlockedLevel) {
          // All nodes in completed levels (below unlockedLevel) are mastered
          newStatus = "mastered";
        } else if (lvl === unlockedLevel) {
          // Current unlocked level: apply the progression rules
          if (skill.levelPosition === 1) {
            newStatus = "mastered";
          } else if (!foundFirstAvailable && skill.status !== "mastered") {
            newStatus = "available";
            foundFirstAvailable = true;
          } else {
            newStatus = "locked";
          }
        } else {
          // Levels above unlockedLevel: all locked
          newStatus = "locked";
        }

        if (skill.status !== newStatus) {
          await db.update(skills)
            .set({ status: newStatus })
            .where(eq(skills.id, skill.id));
        }
      }
    }
  }

  /**
   * Recalculate Y coordinates for all nodes in an area/project/parent skill.
   * Uses a single SQL update with CTE for atomicity:
   * y = 100 + (cumulative_position - 1) * 150
   * where cumulative_position is ROW_NUMBER() ordered by level, then level_position.
   * 
   * This MUST run as a single atomic UPDATE to avoid race conditions where the SELECT
   * might see deleted nodes before the DELETE is committed.
   */
  async recalculateYCoordinates(
    options: { areaId?: string; projectId?: string; parentSkillId?: string }
  ): Promise<void> {
    const { areaId, projectId, parentSkillId } = options;

    // Build parameterized query
    const conditions: string[] = [];
    const params: (string | undefined)[] = [];
    let paramIndex = 1;

    if (areaId) {
      conditions.push(`area_id = $${paramIndex}`);
      params.push(areaId);
      paramIndex++;
    }
    if (projectId) {
      conditions.push(`project_id = $${paramIndex}`);
      params.push(projectId);
      paramIndex++;
    }
    if (parentSkillId) {
      conditions.push(`parent_skill_id = $${paramIndex}`);
      params.push(parentSkillId);
      paramIndex++;
    }

    if (conditions.length === 0) {
      // No filter specified, don't update anything
      return;
    }

    const whereClause = conditions.join(" AND ");

    // Use raw SQL with CTE for atomic update
    // This executes the SELECT and UPDATE in a single SQL statement,
    // ensuring the deleted node is not included in the ranking
    const updateSql = `
      WITH skill_ranking AS (
        SELECT id,
               ROW_NUMBER() OVER (ORDER BY level ASC, level_position ASC) as cumulative_pos
        FROM skills
        WHERE ${whereClause}
      )
      UPDATE skills
      SET y = 100 + (sr.cumulative_pos - 1) * 150
      FROM skill_ranking sr
      WHERE skills.id = sr.id;
    `;

    // Execute with parameterized query
    const cleanParams = params.filter((p) => p !== undefined);
    await pool.query(updateSql, cleanParams);
  }

  async recalculateAvailableStatus(
    level: number,
    options: { areaId?: string; projectId?: string; parentSkillId?: string; excludeSkillId?: string }
  ): Promise<void> {
    const { areaId, projectId, parentSkillId, excludeSkillId } = options;

    // Get all skills in this level, sorted by levelPosition
    const levelSkills = await db.select().from(skills).where(
      and(
        eq(skills.level, level),
        areaId ? eq(skills.areaId, areaId) : undefined,
        projectId ? eq(skills.projectId, projectId) : undefined,
        parentSkillId ? eq(skills.parentSkillId, parentSkillId) : undefined
      )
    ).orderBy(asc(skills.levelPosition));

    if (levelSkills.length === 0) return;

    // Get area or project to check unlockedLevel
    let unlockedLevel = 999; // Default to very high if can't determine
    if (areaId) {
      const areaData = await db.select().from(areas).where(eq(areas.id, areaId));
      if (areaData.length > 0) {
        unlockedLevel = areaData[0].unlockedLevel;
      }
    } else if (projectId) {
      const projectData = await db.select().from(projects).where(eq(projects.id, projectId));
      if (projectData.length > 0) {
        unlockedLevel = projectData[0].unlockedLevel;
      }
    }

    // CRITICAL RULE: Skeleton (position 1) MUST ALWAYS be mastered
    // This is non-negotiable for the level structure
    if (levelSkills[0].levelPosition === 1) {
      if (levelSkills[0].status !== "mastered") {
        await db.update(skills)
          .set({ status: "mastered" })
          .where(eq(skills.id, levelSkills[0].id));
      }
    }

    // Ensure auto-complete nodes are always mastered
    for (const skill of levelSkills) {
      if (skill.isAutoComplete === 1 && skill.status !== "mastered") {
        await db.update(skills)
          .set({ status: "mastered" })
          .where(eq(skills.id, skill.id));
      }
    }

    // If level is blocked (level > unlockedLevel), all non-skeleton nodes must be locked
    if (level > unlockedLevel) {
      for (let i = 1; i < levelSkills.length; i++) {
        const skill = levelSkills[i];
        // Never overwrite status of explicitly-set node
        if (excludeSkillId && skill.id === excludeSkillId) continue;
        if (skill.status !== "locked") {
          await db.update(skills)
            .set({ status: "locked" })
            .where(eq(skills.id, skill.id));
        }
      }
      return; // Exit early - no available nodes in blocked levels
    }

    // For unlocked levels: Find the first non-mastered node (starting from position 2)
    let firstNonMasteredIndex = -1;
    for (let i = 1; i < levelSkills.length; i++) {  // Start from index 1 (position 2)
      if (levelSkills[i].status !== "mastered") {
        firstNonMasteredIndex = i;
        break;
      }
    }

    // Update statuses according to rule:
    // - Position 1 stays mastered (skeleton)
    // - Mastered nodes are NEVER downgraded
    // - First non-mastered node becomes available
    // - All others become locked
    // EXCEPTION: skip nodes that have an explicitly client-provided status (excludeSkillId)
    for (let i = 0; i < levelSkills.length; i++) {
      const skill = levelSkills[i];

      // Skip excluded skill — trust its client-provided status
      if (excludeSkillId && skill.id === excludeSkillId) continue;

      let newStatus: "mastered" | "available" | "locked";

      if (i === 0) {
        // Position 1 (skeleton) is ALWAYS mastered
        newStatus = "mastered";
      } else if (firstNonMasteredIndex === -1) {
        // All nodes are mastered (level complete) - keep them all mastered
        newStatus = "mastered";
      } else if (skill.status === "mastered") {
        // Never downgrade a mastered node
        newStatus = "mastered";
      } else if (i === firstNonMasteredIndex) {
        // First non-mastered node becomes available
        newStatus = "available";
      } else {
        // All others become locked
        newStatus = "locked";
      }

      if (skill.status !== newStatus) {
        await db.update(skills)
          .set({ status: newStatus })
          .where(eq(skills.id, skill.id));
      }
    }
  }

  async consolidateLevelPositions(
    level: number,
    options: { areaId?: string; projectId?: string; parentSkillId?: string }
  ): Promise<void> {
    const { areaId, projectId, parentSkillId } = options;

    // Get all skills in this level, sorted by Y position (visual order)
    const levelSkills = await db.select().from(skills).where(
      and(
        eq(skills.level, level),
        areaId ? eq(skills.areaId, areaId) : undefined,
        projectId ? eq(skills.projectId, projectId) : undefined,
        parentSkillId ? eq(skills.parentSkillId, parentSkillId) : undefined
      )
    ).orderBy(asc(skills.y));

    if (levelSkills.length === 0) return;

    // Update each skill with consecutive levelPosition (1, 2, 3, ...)
    for (let i = 0; i < levelSkills.length; i++) {
      const newPosition = i + 1;
      if (levelSkills[i].levelPosition !== newPosition) {
        await db.update(skills)
          .set({ levelPosition: newPosition })
          .where(eq(skills.id, levelSkills[i].id));
      }
    }
  }

  async recalculateNodeStatusesAfterReorder(
    level: number,
    options: { areaId?: string; projectId?: string; parentSkillId?: string }
  ): Promise<void> {
    // No-op: Node statuses stay with the node, not with the position
    // When reordering, statuses are preserved and only levelPosition/y coordinates swap
    return;
  }

  async generateLevelWithSkills(areaId: string, level: number, startY: number): Promise<{ updatedArea: Area; createdSkills: Skill[] }> {
    const createdSkills: Skill[] = [];
    let previousSkillId: string | null = null;

    // Query for max y value to ensure proper spacing
    const existingSkills = await db.select().from(skills).where(eq(skills.areaId, areaId));
    let calculatedStartY = 100;
    if (existingSkills.length > 0) {
      const maxY = Math.max(...existingSkills.map(s => s.y ?? 0));
      calculatedStartY = maxY + 150;
    }

    // Only treat this as a real level-up if `level` is the immediate next level.
    // Calls that pre-stage a future locked level (level far ahead of the current
    // unlockedLevel) must not overwrite unlockedLevel, or the designer window ends
    // up centered on a level the user hasn't actually unlocked.
    const [currentArea] = await db.select().from(areas).where(eq(areas.id, areaId));
    // Además el nivel anterior tiene que estar completo: "agregar nivel" en el Designer llama
    // a esto con el nivel siguiente aunque el actual no esté terminado.
    const shouldUnlock = currentArea != null && level === currentArea.unlockedLevel + 1
      && await isPreviousLevelCompleted(level, { areaId });
    const levelIsOpen = currentArea != null && (shouldUnlock || level <= currentArea.unlockedLevel);

    // Use a transaction to ensure atomicity
    await db.transaction(async (tx) => {
      // Update area's unlocked level first
      // NOTE: currentXp is NOT incremented here. Node 1 of every level is an
      // auto-mastered, non-clickable decoration node (see isFirstNode below) -
      // it isn't something the user actually confirmed, so it must not count
      // toward the progress bar. Only real confirmations (toggleSkillStatus)
      // grant XP, so the first node the user confirms is the first bar tick.
      await tx.update(areas)
        .set({
          ...(shouldUnlock ? { unlockedLevel: level } : {}),
          nextLevelToAssign: level + 3,
        })
        .where(eq(areas.id, areaId));

      // Create 6 skills for the new level with Spanish default names
      for (let position = 1; position <= 6; position++) {
        const id = randomUUID();
        const deps: string[] = previousSkillId ? [previousSkillId] : [];
        const isFirstNode = position === 1;
        const isSecondNode = position === 2;
        const isFinalNode = position === 6; // Last node is always final node
        
        // Node 1: auto-completing, empty title, always mastered
        // Node 2: unlocked/available (next to unlock after Node 1 is mastered)
        // Nodes 3-6: editable, default Spanish names (Nodo 3, Nodo 4, Nodo 5, Nodo 6), locked initially
        let nodeTitle = "";
        let nodeStatus: "locked" | "available" | "mastered" = "locked";
        
        if (isFirstNode) {
          nodeTitle = "";
          nodeStatus = "mastered";
        } else if (isSecondNode) {
          nodeTitle = "Asigná un paso";
          // solo en un nivel abierto; en un nivel futuro (bloqueado) queda bloqueado
          nodeStatus = levelIsOpen ? "available" : "locked";
        } else {
          nodeTitle = "Asigná un paso";
          nodeStatus = "locked";
        }
        
        const skillData: typeof skills.$inferInsert = {
          id,
          areaId,
          title: nodeTitle,
          description: "",
          x: 50,
          y: calculatedStartY + (position - 1) * 150,
          status: nodeStatus,
          dependencies: deps,
          level,
          levelPosition: position,
          isFinalNode: isFinalNode ? (1 as 0 | 1) : (0 as 0 | 1),
          isAutoComplete: isFirstNode ? (1 as 0 | 1) : (0 as 0 | 1),
          manualLock: 0 as 0 | 1,
        };

        const result = await tx.insert(skills).values(skillData).returning();
        createdSkills.push(result[0]);
        previousSkillId = id;
      }
    });

    // Fetch the updated area
    const updatedAreaResult = await db.select().from(areas).where(eq(areas.id, areaId));
    const updatedArea = updatedAreaResult[0];

    return { updatedArea, createdSkills };
  }

  async generateProjectLevelWithSkills(projectId: string, level: number, startY: number): Promise<{ updatedProject: Project; createdSkills: Skill[] }> {
    const createdSkills: Skill[] = [];
    let previousSkillId: string | null = null;

    // Query for max y value to ensure proper spacing
    const existingSkills = await db.select().from(skills).where(eq(skills.projectId, projectId));
    let calculatedStartY = 100;
    if (existingSkills.length > 0) {
      const maxY = Math.max(...existingSkills.map(s => s.y ?? 0));
      calculatedStartY = maxY + 150;
    }

    // Only treat this as a real level-up if `level` is the immediate next level.
    // Calls that pre-stage a future locked level must not overwrite unlockedLevel.
    const [currentProject] = await db.select().from(projects).where(eq(projects.id, projectId));
    // Además el nivel anterior tiene que estar completo (ver generateLevelWithSkills).
    const shouldUnlock = currentProject != null && level === currentProject.unlockedLevel + 1
      && await isPreviousLevelCompleted(level, { projectId });
    const levelIsOpen = currentProject != null && (shouldUnlock || level <= currentProject.unlockedLevel);

    // NOTE: currentXp is NOT incremented here. Node 1 of every level is an
    // auto-mastered, non-clickable decoration node (see isFirstNode below) -
    // it isn't something the user actually confirmed, so it must not count
    // toward the progress bar. Only real confirmations grant XP, so the
    // first node the user confirms is the first bar tick.
    await db.transaction(async (tx) => {
      await tx.update(projects)
        .set({
          ...(shouldUnlock ? { unlockedLevel: level } : {}),
          nextLevelToAssign: level + 3,
        })
        .where(eq(projects.id, projectId));

      // Create 6 skills for the new level with Spanish default names
      for (let position = 1; position <= 6; position++) {
        const id = randomUUID();
        const deps: string[] = previousSkillId ? [previousSkillId] : [];
        const isFirstNode = position === 1;
        const isSecondNode = position === 2;
        const isFinalNode = position === 6; // Last node is always final node
        
        // Node 1: auto-completing, empty title, always mastered
        // Node 2: unlocked/available (next to unlock after Node 1 is mastered)
        // Nodes 3-6: editable, default Spanish names (Nodo 3, Nodo 4, Nodo 5, Nodo 6), locked initially
        let nodeTitle = "";
        let nodeStatus: "locked" | "available" | "mastered" = "locked";
        
        if (isFirstNode) {
          nodeTitle = "";
          nodeStatus = "mastered";
        } else if (isSecondNode) {
          nodeTitle = "Asigná un paso";
          // solo en un nivel abierto; en un nivel futuro (bloqueado) queda bloqueado
          nodeStatus = levelIsOpen ? "available" : "locked";
        } else {
          nodeTitle = "Asigná un paso";
          nodeStatus = "locked";
        }
        
        const skillData: typeof skills.$inferInsert = {
          id,
          projectId,
          title: nodeTitle,
          description: "",
          x: 50,
          y: calculatedStartY + (position - 1) * 150,
          status: nodeStatus,
          dependencies: deps,
          level,
          levelPosition: position,
          isFinalNode: isFinalNode ? (1 as 0 | 1) : (0 as 0 | 1),
          isAutoComplete: isFirstNode ? (1 as 0 | 1) : (0 as 0 | 1),
          manualLock: 0 as 0 | 1,
        };

        const result = await tx.insert(skills).values(skillData).returning();
        createdSkills.push(result[0]);
        previousSkillId = id;
      }
    });

    const updatedProjectResult = await db.select().from(projects).where(eq(projects.id, projectId));
    const updatedProject = updatedProjectResult[0];

    return { updatedProject, createdSkills };
  }

  // Projects
  async getProjects(userId: string): Promise<Project[]> {
    return await db.select().from(projects).where(
      and(eq(projects.userId, userId), eq(projects.archived, 0))
    );
  }

  async getArchivedProjects(userId: string): Promise<Project[]> {
    return await db.select().from(projects).where(
      and(eq(projects.userId, userId), eq(projects.archived, 1))
    );
  }

  async getProject(id: string): Promise<Project | undefined> {
    const result = await db.select().from(projects).where(eq(projects.id, id));
    return result[0];
  }

  async createProject(project: InsertProject): Promise<Project> {
    const insertData: typeof projects.$inferInsert = {
      id: project.id,
      userId: project.userId,
      name: project.name,
      icon: project.icon,
      description: project.description,
      unlockedLevel: project.unlockedLevel,
      nextLevelToAssign: project.nextLevelToAssign,
      levelSubtitles: project.levelSubtitles as Record<string, string>,
      levelSubtitleDescriptions: project.levelSubtitleDescriptions as Record<string, string>,
      archived: (project.archived ?? 0) as 0 | 1,
      questType: (project.questType ?? "main") as "main" | "side" | "emergent" | "experience",
      currentXp: project.currentXp ?? 0,
      upcoming: (project.upcoming ?? 0) as 0 | 1,
      scheduledUnlockAt: project.scheduledUnlockAt ? new Date(project.scheduledUnlockAt as any) : null,
    };
    const result = await db.insert(projects).values(insertData).returning();
    return result[0];
  }

  async updateProject(id: string, project: Partial<InsertProject>): Promise<Project | undefined> {
    const updateData: Record<string, unknown> = {};
    if (project.name !== undefined) updateData.name = project.name;
    if (project.icon !== undefined) updateData.icon = project.icon;
    if (project.description !== undefined) updateData.description = project.description;
    if (project.unlockedLevel !== undefined) updateData.unlockedLevel = project.unlockedLevel;
    if (project.nextLevelToAssign !== undefined) updateData.nextLevelToAssign = project.nextLevelToAssign;
    if (project.levelSubtitles !== undefined) updateData.levelSubtitles = project.levelSubtitles as Record<string, string>;
    if (project.levelSubtitleDescriptions !== undefined) updateData.levelSubtitleDescriptions = project.levelSubtitleDescriptions as Record<string, string>;
    if (project.archived !== undefined) updateData.archived = project.archived as 0 | 1;
    if (project.endOfAreaLevel !== undefined) updateData.endOfAreaLevel = project.endOfAreaLevel;
    if (project.milestoneLevels !== undefined) updateData.milestoneLevels = project.milestoneLevels as number[];
    if (project.milestoneTitles !== undefined) updateData.milestoneTitles = project.milestoneTitles as Record<string, string>;
    if (project.currentXp !== undefined) updateData.currentXp = project.currentXp;
    if (project.upcoming !== undefined) updateData.upcoming = project.upcoming as 0 | 1;
    if (project.scheduledUnlockAt !== undefined) {
      updateData.scheduledUnlockAt = project.scheduledUnlockAt ? new Date(project.scheduledUnlockAt as any) : null;
    }

    const result = await db.update(projects).set(updateData).where(eq(projects.id, id)).returning();
    return result[0];
  }

  // Activate any "Próximos" projects whose scheduled unlock moment has passed.
  async activateDueUpcomingProjects(userId: string): Promise<void> {
    await db
      .update(projects)
      .set({ upcoming: 0 as 0 | 1, scheduledUnlockAt: null })
      .where(and(eq(projects.userId, userId), eq(projects.upcoming, 1), lte(projects.scheduledUnlockAt, new Date())));
  }

  async addProjectXp(projectId: string, delta: number): Promise<Project | undefined> {
    const result = await db
      .update(projects)
      .set({ currentXp: sql`${projects.currentXp} + ${delta}` })
      .where(eq(projects.id, projectId))
      .returning();
    return result[0];
  }

  async deleteProject(id: string): Promise<void> {
    await db.delete(projects).where(eq(projects.id, id));
  }

  async archiveProject(id: string): Promise<Project | undefined> {
    const result = await db.update(projects).set({ archived: 1 as 0 | 1 }).where(eq(projects.id, id)).returning();
    return result[0];
  }

  async unarchiveProject(id: string): Promise<Project | undefined> {
    const result = await db.update(projects).set({ archived: 0 as 0 | 1 }).where(eq(projects.id, id)).returning();
    return result[0];
  }

  async markProjectSkillsCompletionStar(projectId: string): Promise<void> {
    await db.update(skills).set({ hasCompletionStar: 1 as 0 | 1 }).where(eq(skills.projectId, projectId));
  }

  // Sub-skills
  async getSubSkills(parentSkillId: string): Promise<Skill[]> {
    return await db.select().from(skills).where(eq(skills.parentSkillId, parentSkillId));
  }

  async deleteSubSkills(parentSkillId: string): Promise<void> {
    await db.delete(skills).where(eq(skills.parentSkillId, parentSkillId));
  }

  async countSubSkillsInLevel(parentSkillId: string, level: number): Promise<number> {
    const result = await db.select().from(skills).where(
      and(eq(skills.parentSkillId, parentSkillId), eq(skills.level, level))
    );
    return result.length;
  }

  async generateSubSkillLevel(parentSkillId: string, level: number, startY: number): Promise<{ parentSkill: Skill; createdSkills: Skill[] }> {
    const createdSkills: Skill[] = [];
    let previousSkillId: string | null = null;

    // Query for max y value to ensure proper spacing
    const existingSkills = await db.select().from(skills).where(eq(skills.parentSkillId, parentSkillId));
    let calculatedStartY = 100;
    if (existingSkills.length > 0) {
      const maxY = Math.max(...existingSkills.map(s => s.y ?? 0));
      calculatedStartY = maxY + 150;
    }
    // El subárbol de un nodo Reflexión es de nodos Reflexión.
    const isReflection = await this.isReflectionSkill(parentSkillId);

    await db.transaction(async (tx) => {
      for (let position = 1; position <= 6; position++) {
        const id = randomUUID();
        const deps: string[] = previousSkillId ? [previousSkillId] : [];
        const isFirstNode = position === 1;
        const isLevel1FirstNode = level === 1 && position === 1;
        const isFinalNode = position === 6; // Last node is always final node
        let nodeTitle = "";
        let nodeStatus: "locked" | "available" | "mastered" = "locked";
        
        if (isLevel1FirstNode) {
          nodeTitle = "inicio";
          nodeStatus = "mastered";
        } else if (isFirstNode && level >= 2) {
          nodeTitle = "";
          nodeStatus = "mastered";
        } else {
          // Nodes 2-6: use Spanish default names
          nodeTitle = "Asigná un paso";
          nodeStatus = "locked";
        }
        
        const skillData: typeof skills.$inferInsert = {
          id,
          parentSkillId,
          title: nodeTitle,
          description: "",
          x: 50,
          y: calculatedStartY + (position - 1) * 150,
          status: nodeStatus,
          dependencies: deps,
          level,
          levelPosition: position,
          isFinalNode: isFinalNode ? (1 as 0 | 1) : (0 as 0 | 1),
          isAutoComplete: isFirstNode ? (1 as 0 | 1) : (0 as 0 | 1),
          manualLock: 0 as 0 | 1,
          isReflection,
        };

        const result = await tx.insert(skills).values(skillData).returning();
        createdSkills.push(result[0]);
        previousSkillId = id;
      }
    });

    const parentSkillResult = await db.select().from(skills).where(eq(skills.id, parentSkillId));
    const parentSkill = parentSkillResult[0];

    return { parentSkill, createdSkills };
  }

  // Journal - Characters
  async getJournalCharacters(userId: string): Promise<JournalCharacter[]> {
    return await db.select().from(journalCharacters).where(eq(journalCharacters.userId, userId));
  }

  async getJournalCharacter(id: string): Promise<JournalCharacter | undefined> {
    const result = await db.select().from(journalCharacters).where(eq(journalCharacters.id, id));
    return result[0];
  }

  async createJournalCharacter(character: InsertJournalCharacter): Promise<JournalCharacter> {
    const id = randomUUID();
    const result = await db.insert(journalCharacters).values({ id, ...character }).returning();
    return result[0];
  }

  async updateJournalCharacter(id: string, character: Partial<InsertJournalCharacter>): Promise<JournalCharacter | undefined> {
    const result = await db.update(journalCharacters).set(character).where(eq(journalCharacters.id, id)).returning();
    return result[0];
  }

  async deleteJournalCharacter(id: string): Promise<void> {
    await db.delete(journalCharacters).where(eq(journalCharacters.id, id));
  }

  // Journal - Places
  async getJournalPlaces(userId: string): Promise<JournalPlace[]> {
    return await db.select().from(journalPlaces).where(eq(journalPlaces.userId, userId));
  }

  async getJournalPlace(id: string): Promise<JournalPlace | undefined> {
    const result = await db.select().from(journalPlaces).where(eq(journalPlaces.id, id));
    return result[0];
  }

  async createJournalPlace(place: InsertJournalPlace): Promise<JournalPlace> {
    const id = randomUUID();
    const result = await db.insert(journalPlaces).values({ id, ...place }).returning();
    return result[0];
  }

  async updateJournalPlace(id: string, place: Partial<InsertJournalPlace>): Promise<JournalPlace | undefined> {
    const result = await db.update(journalPlaces).set(place).where(eq(journalPlaces.id, id)).returning();
    return result[0];
  }

  async deleteJournalPlace(id: string): Promise<void> {
    await db.delete(journalPlaces).where(eq(journalPlaces.id, id));
  }

  // Journal - Shadows
  async getJournalShadows(userId: string): Promise<JournalShadow[]> {
    return await db.select().from(journalShadows).where(eq(journalShadows.userId, userId)).orderBy(asc(journalShadows.createdAt));
  }

  async getJournalShadow(id: string): Promise<JournalShadow | undefined> {
    const result = await db.select().from(journalShadows).where(eq(journalShadows.id, id));
    return result[0];
  }

  async createJournalShadow(shadow: InsertJournalShadow): Promise<JournalShadow> {
    const id = randomUUID();
    const safeData = {
      ...shadow,
      defeated: shadow.defeated ? (shadow.defeated as 0 | 1) : undefined
    };
    const result = await db.insert(journalShadows).values({ id, ...safeData }).returning();
    return result[0];
  }

  async updateJournalShadow(id: string, shadow: Partial<InsertJournalShadow>): Promise<JournalShadow | undefined> {
    const safeData = {
      ...shadow,
      defeated: shadow.defeated !== undefined ? (shadow.defeated as 0 | 1) : undefined
    };
    const result = await db.update(journalShadows).set(safeData).where(eq(journalShadows.id, id)).returning();
    return result[0];
  }

  async deleteJournalShadow(id: string): Promise<void> {
    await db.delete(journalShadows).where(eq(journalShadows.id, id));
  }

  // Journal - Shadow pages (bestiary beast extra pages)
  async getJournalShadowPages(shadowId: string): Promise<JournalShadowPage[]> {
    return await db.select().from(journalShadowPages).where(eq(journalShadowPages.shadowId, shadowId)).orderBy(asc(journalShadowPages.pageOrder));
  }

  async getJournalShadowPage(id: string): Promise<JournalShadowPage | undefined> {
    const result = await db.select().from(journalShadowPages).where(eq(journalShadowPages.id, id));
    return result[0];
  }

  async createJournalShadowPage(page: InsertJournalShadowPage): Promise<JournalShadowPage> {
    const id = randomUUID();
    const existing = await this.getJournalShadowPages(page.shadowId);
    const nextOrder = existing.length > 0 ? Math.max(...existing.map((p) => p.pageOrder)) + 1 : 0;
    const result = await db.insert(journalShadowPages).values({ id, ...page, pageOrder: nextOrder }).returning();
    return result[0];
  }

  async updateJournalShadowPage(id: string, page: Partial<InsertJournalShadowPage>): Promise<JournalShadowPage | undefined> {
    const result = await db.update(journalShadowPages).set(page).where(eq(journalShadowPages.id, id)).returning();
    return result[0];
  }

  async deleteJournalShadowPage(id: string): Promise<void> {
    await db.delete(journalShadowPages).where(eq(journalShadowPages.id, id));
  }

  // Profile - Values
  async getProfileValues(userId: string): Promise<ProfileValue[]> {
    return await db.select().from(profileValues).where(eq(profileValues.userId, userId));
  }

  async getProfileValue(id: string): Promise<ProfileValue | undefined> {
    const result = await db.select().from(profileValues).where(eq(profileValues.id, id));
    return result[0];
  }

  async createProfileValue(value: InsertProfileValue): Promise<ProfileValue> {
    const id = randomUUID();
    const result = await db.insert(profileValues).values({ id, ...value }).returning();
    return result[0];
  }

  async updateProfileValue(id: string, value: Partial<InsertProfileValue>): Promise<ProfileValue | undefined> {
    const result = await db.update(profileValues).set(value).where(eq(profileValues.id, id)).returning();
    return result[0];
  }

  async deleteProfileValue(id: string): Promise<void> {
    await db.delete(profileValues).where(eq(profileValues.id, id));
  }

  // Profile - Likes
  async getProfileLikes(userId: string): Promise<ProfileLike[]> {
    return await db.select().from(profileLikes).where(eq(profileLikes.userId, userId));
  }

  async getProfileLike(id: string): Promise<ProfileLike | undefined> {
    const result = await db.select().from(profileLikes).where(eq(profileLikes.id, id));
    return result[0];
  }

  async createProfileLike(like: InsertProfileLike): Promise<ProfileLike> {
    const id = randomUUID();
    const result = await db.insert(profileLikes).values({ id, ...like }).returning();
    return result[0];
  }

  async updateProfileLike(id: string, like: Partial<InsertProfileLike>): Promise<ProfileLike | undefined> {
    const result = await db.update(profileLikes).set(like).where(eq(profileLikes.id, id)).returning();
    return result[0];
  }

  async deleteProfileLike(id: string): Promise<void> {
    await db.delete(profileLikes).where(eq(profileLikes.id, id));
  }

  // Profile - Experiences
  async getProfileExperiences(userId: string): Promise<ProfileExperience[]> {
    return await db.select().from(profileExperiences).where(eq(profileExperiences.userId, userId));
  }

  async getProfileExperience(id: string): Promise<ProfileExperience | undefined> {
    const result = await db.select().from(profileExperiences).where(eq(profileExperiences.id, id));
    return result[0];
  }

  async createProfileExperience(experience: InsertProfileExperience): Promise<ProfileExperience> {
    const id = randomUUID();
    const result = await db.insert(profileExperiences).values({ id, ...experience }).returning();
    return result[0];
  }

  async updateProfileExperience(id: string, experience: Partial<InsertProfileExperience>): Promise<ProfileExperience | undefined> {
    const result = await db.update(profileExperiences).set(experience).where(eq(profileExperiences.id, id)).returning();
    return result[0];
  }

  async deleteProfileExperience(id: string): Promise<void> {
    await db.delete(profileExperiences).where(eq(profileExperiences.id, id));
  }

  // Profile - Contributions
  async getProfileContributions(userId: string): Promise<ProfileContribution[]> {
    return await db.select().from(profileContributions).where(eq(profileContributions.userId, userId));
  }

  async getProfileContribution(id: string): Promise<ProfileContribution | undefined> {
    const result = await db.select().from(profileContributions).where(eq(profileContributions.id, id));
    return result[0];
  }

  async createProfileContribution(contribution: InsertProfileContribution): Promise<ProfileContribution> {
    const id = randomUUID();
    const result = await db.insert(profileContributions).values({ id, ...contribution }).returning();
    return result[0];
  }

  async updateProfileContribution(id: string, contribution: Partial<InsertProfileContribution>): Promise<ProfileContribution | undefined> {
    const result = await db.update(profileContributions).set(contribution).where(eq(profileContributions.id, id)).returning();
    return result[0];
  }

  async deleteProfileContribution(id: string): Promise<void> {
    await db.delete(profileContributions).where(eq(profileContributions.id, id));
  }

  async getProfileExperiencesBySource(userId: string, type: "area" | "project", sourceId: string): Promise<ProfileExperience[]> {
    if (type === "area") {
      return await db.select().from(profileExperiences).where(
        and(eq(profileExperiences.userId, userId), eq(profileExperiences.areaId, sourceId))
      );
    } else {
      return await db.select().from(profileExperiences).where(
        and(eq(profileExperiences.userId, userId), eq(profileExperiences.projectId, sourceId))
      );
    }
  }

  async getProfileContributionsBySource(userId: string, type: "area" | "project", sourceId: string): Promise<ProfileContribution[]> {
    if (type === "area") {
      return await db.select().from(profileContributions).where(
        and(eq(profileContributions.userId, userId), eq(profileContributions.areaId, sourceId))
      );
    } else {
      return await db.select().from(profileContributions).where(
        and(eq(profileContributions.userId, userId), eq(profileContributions.projectId, sourceId))
      );
    }
  }

  // Source Descriptions
  async getSourceDescriptions(userId: string, type: "area" | "project", sourceId: string): Promise<SourceDescription[]> {
    if (type === "area") {
      return await db.select().from(sourceDescriptions).where(
        and(eq(sourceDescriptions.userId, userId), eq(sourceDescriptions.areaId, sourceId))
      );
    } else {
      return await db.select().from(sourceDescriptions).where(
        and(eq(sourceDescriptions.userId, userId), eq(sourceDescriptions.projectId, sourceId))
      );
    }
  }

  async createSourceDescription(entry: InsertSourceDescription): Promise<SourceDescription> {
    const id = randomUUID();
    const result = await db.insert(sourceDescriptions).values({ id, ...entry }).returning();
    return result[0];
  }

  async updateSourceDescription(id: string, entry: Partial<InsertSourceDescription>): Promise<SourceDescription | undefined> {
    const result = await db.update(sourceDescriptions).set(entry).where(eq(sourceDescriptions.id, id)).returning();
    return result[0];
  }

  async deleteSourceDescription(id: string): Promise<void> {
    await db.delete(sourceDescriptions).where(eq(sourceDescriptions.id, id));
  }

  // Source Growth
  async getSourceGrowth(userId: string, type: "area" | "project", sourceId: string): Promise<SourceGrowth[]> {
    if (type === "area") {
      return await db.select().from(sourceGrowth).where(
        and(eq(sourceGrowth.userId, userId), eq(sourceGrowth.areaId, sourceId))
      );
    } else {
      return await db.select().from(sourceGrowth).where(
        and(eq(sourceGrowth.userId, userId), eq(sourceGrowth.projectId, sourceId))
      );
    }
  }

  async createSourceGrowth(entry: InsertSourceGrowth): Promise<SourceGrowth> {
    const id = randomUUID();
    const insertData: typeof sourceGrowth.$inferInsert = {
      ...entry,
      id,
      experienceIds: Array.isArray(entry.experienceIds) ? (entry.experienceIds as string[]) : [],
      contributionIds: Array.isArray(entry.contributionIds) ? (entry.contributionIds as string[]) : [],
    };
    const result = await db.insert(sourceGrowth).values(insertData).returning();
    return result[0];
  }

  async updateSourceGrowth(id: string, entry: Partial<InsertSourceGrowth>): Promise<SourceGrowth | undefined> {
    const updateData: Record<string, any> = { ...entry };
    if (entry.experienceIds !== undefined) {
      updateData.experienceIds = Array.isArray(entry.experienceIds) ? (entry.experienceIds as string[]) : [];
    }
    if (entry.contributionIds !== undefined) {
      updateData.contributionIds = Array.isArray(entry.contributionIds) ? (entry.contributionIds as string[]) : [];
    }
    const result = await db.update(sourceGrowth).set(updateData).where(eq(sourceGrowth.id, id)).returning();
    return result[0];
  }

  async deleteSourceGrowth(id: string): Promise<void> {
    await db.delete(sourceGrowth).where(eq(sourceGrowth.id, id));
  }

  // Source Objectives
  async getSourceObjectives(userId: string, type: "area" | "project", sourceId: string): Promise<SourceObjective[]> {
    if (type === "area") {
      return await db.select().from(sourceObjectives).where(
        and(eq(sourceObjectives.userId, userId), eq(sourceObjectives.areaId, sourceId))
      );
    } else {
      return await db.select().from(sourceObjectives).where(
        and(eq(sourceObjectives.userId, userId), eq(sourceObjectives.projectId, sourceId))
      );
    }
  }

  async createSourceObjective(entry: InsertSourceObjective): Promise<SourceObjective> {
    const id = randomUUID();
    const result = await db.insert(sourceObjectives).values({ id, ...entry }).returning();
    return result[0];
  }

  async updateSourceObjective(id: string, entry: Partial<InsertSourceObjective>): Promise<SourceObjective | undefined> {
    const result = await db.update(sourceObjectives).set(entry).where(eq(sourceObjectives.id, id)).returning();
    return result[0];
  }

  async deleteSourceObjective(id: string): Promise<void> {
    await db.delete(sourceObjectives).where(eq(sourceObjectives.id, id));
  }

  // Source Beliefs
  async getSourceBeliefs(userId: string, type: "area" | "project", sourceId: string): Promise<SourceBelief[]> {
    if (type === "area") {
      return await db.select().from(sourceBeliefs).where(
        and(eq(sourceBeliefs.userId, userId), eq(sourceBeliefs.areaId, sourceId))
      );
    } else {
      return await db.select().from(sourceBeliefs).where(
        and(eq(sourceBeliefs.userId, userId), eq(sourceBeliefs.projectId, sourceId))
      );
    }
  }

  async createSourceBelief(entry: InsertSourceBelief): Promise<SourceBelief> {
    const id = randomUUID();
    const result = await db.insert(sourceBeliefs).values({ id, ...entry }).returning();
    return result[0];
  }

  async updateSourceBelief(id: string, entry: Partial<InsertSourceBelief>): Promise<SourceBelief | undefined> {
    const result = await db.update(sourceBeliefs).set(entry).where(eq(sourceBeliefs.id, id)).returning();
    return result[0];
  }

  async deleteSourceBelief(id: string): Promise<void> {
    await db.delete(sourceBeliefs).where(eq(sourceBeliefs.id, id));
  }

  // Source Vision
  async getSourceVision(userId: string, type: "area" | "project", sourceId: string): Promise<SourceVision[]> {
    if (type === "area") {
      return await db.select().from(sourceVision).where(
        and(eq(sourceVision.userId, userId), eq(sourceVision.areaId, sourceId))
      );
    } else {
      return await db.select().from(sourceVision).where(
        and(eq(sourceVision.userId, userId), eq(sourceVision.projectId, sourceId))
      );
    }
  }

  async createSourceVision(entry: InsertSourceVision): Promise<SourceVision> {
    const id = randomUUID();
    const result = await db.insert(sourceVision).values({ id, ...entry }).returning();
    return result[0];
  }

  async updateSourceVision(id: string, entry: Partial<InsertSourceVision>): Promise<SourceVision | undefined> {
    const result = await db.update(sourceVision).set(entry).where(eq(sourceVision.id, id)).returning();
    return result[0];
  }

  async deleteSourceVision(id: string): Promise<void> {
    await db.delete(sourceVision).where(eq(sourceVision.id, id));
  }

  async getSourcePowers(userId: string, type: "area" | "project", sourceId: string): Promise<SourcePowers[]> {
    if (type === "area") {
      return await db.select().from(sourcePowers).where(
        and(eq(sourcePowers.userId, userId), eq(sourcePowers.areaId, sourceId))
      );
    } else {
      return await db.select().from(sourcePowers).where(
        and(eq(sourcePowers.userId, userId), eq(sourcePowers.projectId, sourceId))
      );
    }
  }

  // Poderes sueltos (sin área ni proyecto) -- sección "+ poderes" del Journal.
  async getUnassignedSourcePowers(userId: string): Promise<SourcePowers[]> {
    return await db.select().from(sourcePowers).where(
      and(eq(sourcePowers.userId, userId), isNull(sourcePowers.areaId), isNull(sourcePowers.projectId))
    );
  }

  async createSourcePower(entry: InsertSourcePowers): Promise<SourcePowers> {
    const id = randomUUID();
    const entryData = {
      id,
      name: entry.name,
      description: entry.description,
      userId: entry.userId,
      areaId: entry.areaId,
      projectId: entry.projectId,
      isUnlocked: 0 as 0 | 1 | 2,
    };
    const result = await db.insert(sourcePowers).values(entryData).returning();
    return result[0];
  }

  async updateSourcePower(id: string, entry: Partial<InsertSourcePowers>): Promise<SourcePowers | undefined> {
    const updateData: Record<string, any> = {};
    if (entry.name !== undefined) updateData.name = entry.name;
    if (entry.description !== undefined) updateData.description = entry.description;
    if (entry.userId !== undefined) updateData.userId = entry.userId;
    if (entry.areaId !== undefined) updateData.areaId = entry.areaId;
    if (entry.projectId !== undefined) updateData.projectId = entry.projectId;
    if (entry.isUnlocked !== undefined) updateData.isUnlocked = entry.isUnlocked as 0 | 1 | 2;
    
    const result = await db.update(sourcePowers).set(updateData).where(eq(sourcePowers.id, id)).returning();
    return result[0];
  }

  async deleteSourcePower(id: string): Promise<void> {
    await db.delete(sourcePowers).where(eq(sourcePowers.id, id));
  }

  async getSourceBugs(userId: string, type: "area" | "project", sourceId: string): Promise<Array<SourceBug & { registros: SourceBugRecord[] }>> {
    const bugs = type === "area"
      ? await db.select().from(sourceBugs).where(and(eq(sourceBugs.userId, userId), eq(sourceBugs.areaId, sourceId)))
      : await db.select().from(sourceBugs).where(and(eq(sourceBugs.userId, userId), eq(sourceBugs.projectId, sourceId)));

    if (bugs.length === 0) {
      return [];
    }

    const bugIds = bugs.map((bug) => bug.id);

    let records: Array<SourceBugRecord & { skillName?: string | null; skillNames?: string[] }> = [];
    try {
      const fetchedRecords = await db.select().from(sourceBugRecords).where(inArray(sourceBugRecords.bugId, bugIds));
      const recordSkillIds = (record: SourceBugRecord) =>
        Array.isArray(record.skillIds) && record.skillIds.length > 0
          ? record.skillIds
          : record.skillId ? [record.skillId] : [];
      const linkedSkillIds = Array.from(new Set(fetchedRecords.flatMap(recordSkillIds)));
      const linkedSkillNames = linkedSkillIds.length > 0
        ? await db
            .select({ id: globalSkills.id, name: globalSkills.name })
            .from(globalSkills)
            .where(and(eq(globalSkills.userId, userId), inArray(globalSkills.id, linkedSkillIds)))
        : [];
      const skillNameById = new Map(linkedSkillNames.map((skill) => [skill.id, skill.name]));

      records = fetchedRecords.map((record) => {
        const ids = recordSkillIds(record);
        const names = ids.map((id) => skillNameById.get(id)).filter((name): name is string => !!name);
        return {
          ...record,
          skillName: names[0] ?? null,
          skillNames: names,
        };
      });
    } catch (error: any) {
      // Backward compatibility: if DB hasn't run migration yet, return records without linked-skill metadata.
      if (String(error?.message || "").includes("skill_id")) {
        const fallbackRecords = await db
          .select({
            id: sourceBugRecords.id,
            bugId: sourceBugRecords.bugId,
            userId: sourceBugRecords.userId,
            fecha: sourceBugRecords.fecha,
            situacion: sourceBugRecords.situacion,
            disparador: sourceBugRecords.disparador,
            estrategia: sourceBugRecords.estrategia,
            resultado: sourceBugRecords.resultado,
            createdAt: sourceBugRecords.createdAt,
          })
          .from(sourceBugRecords)
          .where(inArray(sourceBugRecords.bugId, bugIds));

        records = fallbackRecords.map((record) => ({
          ...record,
          skillId: null,
          skillName: null,
        })) as Array<SourceBugRecord & { skillName?: string | null }>;
      } else {
        throw error;
      }
    }

    return bugs.map((bug) => {
      const normalizedStatus = normalizeSourceBugStatus(String(bug.status));
      const normalizedVictoryCount = normalizedStatus === "debugueado"
        ? 5
        : Math.min(bug.victoryCount || 0, 5);

      return {
        ...bug,
        status: normalizedStatus,
        victoryCount: normalizedVictoryCount,
        registros: records
          .filter((record) => record.bugId === bug.id)
          .sort((a, b) => b.fecha.localeCompare(a.fecha)),
      };
    });
  }

  async getSourceBug(id: string): Promise<SourceBug | undefined> {
    const result = await db.select().from(sourceBugs).where(eq(sourceBugs.id, id));
    return result[0];
  }

  async getSourceBugRecord(id: string): Promise<SourceBugRecord | undefined> {
    const result = await db.select().from(sourceBugRecords).where(eq(sourceBugRecords.id, id));
    return result[0];
  }

  async createSourceBug(entry: InsertSourceBug): Promise<SourceBug> {
    const id = randomUUID();
    const insertData: typeof sourceBugs.$inferInsert = {
      id,
      userId: entry.userId,
      areaId: entry.areaId,
      projectId: entry.projectId,
      nombre: entry.nombre,
      status: entry.status,
      victoryCount: entry.victoryCount,
      desc: entry.desc,
      aparece: Array.isArray(entry.aparece) ? (entry.aparece as string[]) : [],
      disparadores: Array.isArray(entry.disparadores) ? (entry.disparadores as string[]) : [],
      estrategias: Array.isArray(entry.estrategias) ? (entry.estrategias as string[]) : [],
      categoria: entry.categoria ?? "",
      accion: entry.accion ?? "",
      barMode: entry.barMode ?? "victorias",
      manualDebugueado: entry.manualDebugueado ?? 0,
      reflexiones: Array.isArray(entry.reflexiones) ? (entry.reflexiones as SourceBugReflexion[]) : [],
      kind: entry.kind === "acierto" ? "acierto" : "error",
    };
    if (insertData.manualDebugueado === 1) insertData.status = "debugueado";
    const result = await db.insert(sourceBugs).values(insertData).returning();
    return result[0];
  }

  async updateSourceBug(id: string, entry: Partial<InsertSourceBug>): Promise<SourceBug | undefined> {
    const updateData: Record<string, any> = { updatedAt: new Date() };
    if (entry.userId !== undefined) updateData.userId = entry.userId;
    if (entry.areaId !== undefined) updateData.areaId = entry.areaId;
    if (entry.projectId !== undefined) updateData.projectId = entry.projectId;
    if (entry.nombre !== undefined) updateData.nombre = entry.nombre;
    if (entry.status !== undefined) updateData.status = entry.status;
    if (entry.victoryCount !== undefined) updateData.victoryCount = entry.victoryCount;
    if (entry.desc !== undefined) updateData.desc = entry.desc;
    if (entry.aparece !== undefined) updateData.aparece = Array.isArray(entry.aparece) ? (entry.aparece as string[]) : [];
    if (entry.disparadores !== undefined) updateData.disparadores = Array.isArray(entry.disparadores) ? (entry.disparadores as string[]) : [];
    if (entry.estrategias !== undefined) updateData.estrategias = Array.isArray(entry.estrategias) ? (entry.estrategias as string[]) : [];
    if (entry.categoria !== undefined) updateData.categoria = entry.categoria;
    if (entry.accion !== undefined) updateData.accion = entry.accion;
    if (entry.barMode !== undefined) updateData.barMode = entry.barMode;
    if (entry.manualDebugueado !== undefined) updateData.manualDebugueado = entry.manualDebugueado ? 1 : 0;
    if (entry.reflexiones !== undefined) updateData.reflexiones = Array.isArray(entry.reflexiones) ? (entry.reflexiones as SourceBugReflexion[]) : [];

    const result = await db
      .update(sourceBugs)
      .set(updateData)
      .where(eq(sourceBugs.id, id))
      .returning();

    // Cambio manual de status/victoryCount (menú de status del bug): espejar la barra a los
    // errores de nodo vinculados, que comparten esta misma barra.
    if (result[0] && (entry.status !== undefined || entry.victoryCount !== undefined)) {
      const bug = result[0];
      const mirroredPoints = bug.status === "debugueado" ? 50 : Math.max(-50, Math.min(50, (bug.victoryCount || 0) * 10));
      await db.update(nodeErrors).set({ points: mirroredPoints, updatedAt: new Date() }).where(eq(nodeErrors.bugId, id));
    }

    // Marcar/desmarcar debugueado a mano recalcula el status desde los registros.
    if (result[0] && entry.manualDebugueado !== undefined && entry.status === undefined) {
      await this.recalculateSourceBugProgress(id);
      return this.getSourceBug(id);
    }

    return result[0];
  }

  async deleteSourceBug(id: string): Promise<void> {
    await db.delete(sourceBugs).where(eq(sourceBugs.id, id));
  }

  private async recalculateSourceBugProgress(bugId: string): Promise<{ points: number; victoryCount: number; status: "identificado" | "debugueando" | "debugueado" }> {
    const records = await db
      .select()
      .from(sourceBugRecords)
      .where(eq(sourceBugRecords.bugId, bugId))
      .orderBy(asc(sourceBugRecords.fecha), asc(sourceBugRecords.createdAt));

    // Barra unificada con la del error del nodo: una victoria vale +10 y una derrota -10,
    // igual que el +10/-10 del Step 3 "Bugs" del nodo -- son la MISMA acción sobre la MISMA
    // barra (-50 a 50, empate no la mueve).
    let points = 0;
    for (const record of records) {
      if (record.resultado === "victoria") points = Math.min(50, points + 10);
      else if (record.resultado === "derrota") points = Math.max(-50, points - 10);
    }

    const victoryCount = Math.max(0, Math.round(points / 10));
    // Debugueado a mano (desde un registro o la edición del error) gana sobre la barra.
    const [bugRow] = await db.select({ manualDebugueado: sourceBugs.manualDebugueado }).from(sourceBugs).where(eq(sourceBugs.id, bugId));
    const manual = bugRow?.manualDebugueado === 1;
    const status: "identificado" | "debugueando" | "debugueado" =
      manual || points >= 50 ? "debugueado" : records.length > 0 ? "debugueando" : "identificado";
    if (manual) points = 50;

    await db
      .update(sourceBugs)
      .set({ status, victoryCount, updatedAt: new Date() })
      .where(eq(sourceBugs.id, bugId));

    // Espejo a los errores de nodo vinculados: su barra -50..50 ES esta.
    await db
      .update(nodeErrors)
      .set({ points, updatedAt: new Date() })
      .where(eq(nodeErrors.bugId, bugId));

    return { points, victoryCount, status };
  }

  async createSourceBugRecord(entry: InsertSourceBugRecord): Promise<SourceBugRecord> {
    const id = randomUUID();
    const result = await db.insert(sourceBugRecords).values({ id, ...entry } as any).returning();

    await this.recalculateSourceBugProgress(entry.bugId);

    return result[0];
  }

  async updateSourceBugRecord(id: string, entry: Partial<InsertSourceBugRecord>): Promise<SourceBugRecord | undefined> {
    const result = await db
      .update(sourceBugRecords)
      .set(entry as any)
      .where(eq(sourceBugRecords.id, id))
      .returning();
    if (result[0]) {
      await this.recalculateSourceBugProgress(result[0].bugId);
    }
    return result[0];
  }

  async deleteSourceBugRecord(id: string): Promise<void> {
    const existing = await db.select().from(sourceBugRecords).where(eq(sourceBugRecords.id, id));
    const bugId = existing[0]?.bugId;
    await db.delete(sourceBugRecords).where(eq(sourceBugRecords.id, id));
    if (bugId) {
      await this.recalculateSourceBugProgress(bugId);
    }
  }

  // Node Errors
  async getAllNodeErrors(userId: string): Promise<NodeError[]> {
    return await db
      .select()
      .from(nodeErrors)
      .where(eq(nodeErrors.userId, userId))
      .orderBy(asc(nodeErrors.createdAt));
  }

  // Devuelve los errores propios de este nodo (skillId) más, si se pasa el área/proyecto activo:
  // los que se cargaron directo ahí (sin nodo, desde el Journal), Y los que se cargaron en
  // CUALQUIER OTRO nodo (o subskill, a cualquier profundidad) de esa misma área/proyecto -- así
  // un error agregado en un nodo queda disponible como opción para el resto de los nodos del área.
  async getNodeErrors(userId: string, skillId: string, scope?: { areaId?: string; projectId?: string }): Promise<NodeError[]> {
    const scopeConditions = [eq(nodeErrors.skillId, skillId)];
    if (scope?.areaId) scopeConditions.push(eq(nodeErrors.areaId, scope.areaId));
    if (scope?.projectId) scopeConditions.push(eq(nodeErrors.projectId, scope.projectId));

    if (scope?.areaId || scope?.projectId) {
      const scopedSkillIds = await this.getAllSkillIdsInScope({ areaId: scope.areaId, projectId: scope.projectId });
      if (scopedSkillIds.length > 0) {
        scopeConditions.push(inArray(nodeErrors.skillId, scopedSkillIds));
      }
    }

    return await db
      .select()
      .from(nodeErrors)
      .where(and(eq(nodeErrors.userId, userId), or(...scopeConditions)))
      .orderBy(asc(nodeErrors.createdAt));
  }

  async getNodeError(id: string): Promise<NodeError | undefined> {
    const result = await db.select().from(nodeErrors).where(eq(nodeErrors.id, id));
    return result[0];
  }

  async createNodeError(entry: InsertNodeError): Promise<NodeError> {
    const id = randomUUID();
    const result = await db.insert(nodeErrors).values({ id, ...entry } as any).returning();
    return result[0];
  }

  async updateNodeError(id: string, entry: Partial<InsertNodeError>): Promise<NodeError | undefined> {
    const result = await db
      .update(nodeErrors)
      .set({ ...entry, updatedAt: new Date() } as any)
      .where(eq(nodeErrors.id, id))
      .returning();
    return result[0];
  }

  async deleteNodeError(id: string): Promise<void> {
    await db.delete(nodeErrors).where(eq(nodeErrors.id, id));
  }

  // Aplica el delta a los puntos del error (clamp -50 a 50, firmado -- ver getErrorBarBlocks en
  // ErrorProgressPopup.tsx), deja registrado el movimiento -- con la estrategia usada en un
  // +10, o el disparador en un -10 -- y devuelve el antes/después para que la ruta arme el
  // pop-up de progreso y detecte "vencido" (cruzar el techo de 50 desde abajo).
  async createNodeErrorRecord(errorId: string, delta: 10 | -10, userId?: string | null, estrategia?: string | null, disparador?: string | null): Promise<{ record: NodeErrorRecord; pointsBefore: number; pointsAfter: number }> {
    const existing = await this.getNodeError(errorId);
    const pointsBefore = existing?.points ?? 0;
    const pointsAfter = Math.min(50, Math.max(-50, pointsBefore + delta));

    const id = randomUUID();
    const [record] = await db
      .insert(nodeErrorRecords)
      .values({ id, errorId, userId: userId ?? null, delta, estrategia: estrategia ?? null, disparador: disparador ?? null } as any)
      .returning();

    await db
      .update(nodeErrors)
      .set({ points: pointsAfter, updatedAt: new Date() })
      .where(eq(nodeErrors.id, errorId));

    return { record, pointsBefore, pointsAfter };
  }

  // Crea (si todavía no existe) el source_bug 1:1 de este error y devuelve su id. Idempotente.
  async ensureNodeErrorBug(nodeErrorId: string, overrides?: NodeErrorBugOverrides): Promise<string | null> {
    const err = await this.getNodeError(nodeErrorId);
    if (!err) return null;
    if (err.bugId) return err.bugId;
    if (!err.areaId && !err.projectId && !err.skillId) return null;

    let areaId = err.areaId ?? null;
    let projectId = err.projectId ?? null;
    if (!areaId && !projectId && err.skillId) {
      const skill = await this.getSkill(err.skillId);
      areaId = skill?.areaId ?? null;
      projectId = skill?.projectId ?? null;
    }
    if (!areaId && !projectId) return null;

    const bug = await this.createSourceBug({
      userId: err.userId ?? null,
      areaId,
      projectId,
      nombre: err.nombre,
      status: "identificado",
      victoryCount: 0,
      desc: overrides?.desc ?? err.comoSi ?? "",
      aparece: [],
      disparadores: Array.isArray(err.disparadores) ? err.disparadores : [],
      estrategias: Array.isArray(err.estrategias) ? err.estrategias : [],
      kind: "error",
      ...(overrides?.accion !== undefined ? { accion: overrides.accion } : {}),
      ...(overrides?.categoria !== undefined ? { categoria: overrides.categoria } : {}),
      ...(overrides?.barMode !== undefined ? { barMode: overrides.barMode } : {}),
      ...(overrides?.reflexiones !== undefined ? { reflexiones: overrides.reflexiones } : {}),
    } as InsertSourceBug);

    await db.update(nodeErrors).set({ bugId: bug.id, updatedAt: new Date() }).where(eq(nodeErrors.id, nodeErrorId));

    // Si el error ya tenía puntos (barra avanzada antes de existir el bug), se siembran los
    // registros equivalentes para que la barra compartida arranque en el mismo valor.
    const existingPoints = err.points ?? 0;
    const steps = Math.round(Math.abs(existingPoints) / 10);
    if (steps > 0) {
      const resultado = existingPoints > 0 ? "victoria" : "derrota";
      const estrategia = existingPoints > 0 ? (Array.isArray(err.estrategias) && err.estrategias[0]) || "" : "";
      const disparador = existingPoints < 0 ? (Array.isArray(err.disparadores) && err.disparadores[0]) || "" : "";
      const fecha = new Date().toISOString().slice(0, 10);
      for (let i = 0; i < steps; i++) {
        await db.insert(sourceBugRecords).values({
          id: randomUUID(),
          bugId: bug.id,
          userId: err.userId ?? null,
          fecha,
          situacion: err.comoSi || err.nombre,
          disparador,
          estrategia,
          resultado,
        } as any);
      }
      await this.recalculateSourceBugProgress(bug.id);
    }

    return bug.id;
  }

  async ensureBugNodeError(bugId: string): Promise<void> {
    const bug = await this.getSourceBug(bugId);
    if (!bug || bug.kind !== "error") return;
    const [linked] = await db.select({ id: nodeErrors.id }).from(nodeErrors).where(eq(nodeErrors.bugId, bugId));
    if (linked) return;
    const points = bug.manualDebugueado === 1 ? 50 : Math.max(-50, Math.min(50, (bug.victoryCount ?? 0) * 10));
    await db.insert(nodeErrors).values({
      id: randomUUID(),
      userId: bug.userId ?? null,
      skillId: null,
      areaId: bug.areaId ?? null,
      projectId: bug.projectId ?? null,
      nombre: bug.nombre,
      comoSi: "",
      points,
      confirmed: 1,
      estrategias: Array.isArray(bug.estrategias) ? bug.estrategias : [],
      disparadores: Array.isArray(bug.disparadores) ? bug.disparadores : [],
      bugId,
    } as any);
  }

  async syncBugToNodeErrors(bug: SourceBug): Promise<void> {
    if (bug.kind !== "error") return;
    await db
      .update(nodeErrors)
      .set({
        nombre: bug.nombre,
        estrategias: Array.isArray(bug.estrategias) ? bug.estrategias : [],
        disparadores: Array.isArray(bug.disparadores) ? bug.disparadores : [],
        updatedAt: new Date(),
      })
      .where(eq(nodeErrors.bugId, bug.id));
  }

  async syncNodeErrorToBug(err: NodeError): Promise<void> {
    if (!err.bugId) return;
    await db.update(sourceBugs).set({ nombre: err.nombre, updatedAt: new Date() }).where(eq(sourceBugs.id, err.bugId));
    await this.appendSourceBugListItems(err.bugId, "estrategias", Array.isArray(err.estrategias) ? err.estrategias : []);
    await this.appendSourceBugListItems(err.bugId, "disparadores", Array.isArray(err.disparadores) ? err.disparadores : []);
  }

  async deleteNodeErrorsOfBug(bugId: string): Promise<void> {
    await db.delete(nodeErrors).where(eq(nodeErrors.bugId, bugId));
  }

  async linkAllErrors(): Promise<void> {
    // Errores de nodo con área/quest (o nodo) que todavía no tenían su bug en el Journal.
    const unlinked = await db.select({ id: nodeErrors.id }).from(nodeErrors).where(isNull(nodeErrors.bugId));
    for (const row of unlinked) {
      await this.ensureNodeErrorBug(row.id);
    }
    // Errores del Journal que todavía no existían como error de nodo.
    const bugs = await db
      .select({ id: sourceBugs.id })
      .from(sourceBugs)
      .where(and(eq(sourceBugs.kind, "error"), sql`NOT EXISTS (SELECT 1 FROM node_errors ne WHERE ne.bug_id = ${sourceBugs.id})`));
    for (const row of bugs) {
      await this.ensureBugNodeError(row.id);
    }
  }

  async appendSourceBugListItems(bugId: string, field: "disparadores" | "estrategias", items: string[]): Promise<void> {
    const clean = items.map((s) => s.trim()).filter(Boolean);
    if (clean.length === 0) return;
    const bug = await this.getSourceBug(bugId);
    if (!bug) return;
    const current = Array.isArray((bug as any)[field]) ? ((bug as any)[field] as string[]) : [];
    const merged = Array.from(new Set([...current, ...clean]));
    if (merged.length === current.length) return;
    await db.update(sourceBugs).set({ [field]: merged, updatedAt: new Date() } as any).where(eq(sourceBugs.id, bugId));
  }

  // Profile - Missions
  async getProfileMissions(userId: string): Promise<ProfileMission[]> {
    return await db.select().from(profileMissions).where(eq(profileMissions.userId, userId));
  }

  async getProfileMissionEntry(id: string): Promise<ProfileMission | undefined> {
    const result = await db.select().from(profileMissions).where(eq(profileMissions.id, id));
    return result[0];
  }

  async createProfileMission(mission: InsertProfileMission): Promise<ProfileMission> {
    const id = randomUUID();
    const result = await db.insert(profileMissions).values({ id, ...mission }).returning();
    return result[0];
  }

  async updateProfileMission(id: string, mission: Partial<InsertProfileMission>): Promise<ProfileMission | undefined> {
    const result = await db.update(profileMissions).set(mission).where(eq(profileMissions.id, id)).returning();
    return result[0];
  }

  async deleteProfileMission(id: string): Promise<void> {
    await db.delete(profileMissions).where(eq(profileMissions.id, id));
  }

  // Profile - About Entries
  async getProfileAboutEntries(userId: string): Promise<ProfileAboutEntry[]> {
    return await db.select().from(profileAboutEntries).where(eq(profileAboutEntries.userId, userId));
  }

  async getProfileAboutEntry(id: string): Promise<ProfileAboutEntry | undefined> {
    const result = await db.select().from(profileAboutEntries).where(eq(profileAboutEntries.id, id));
    return result[0];
  }

  async createProfileAboutEntry(entry: InsertProfileAboutEntry): Promise<ProfileAboutEntry> {
    const id = randomUUID();
    const result = await db.insert(profileAboutEntries).values({ id, ...entry }).returning();
    return result[0];
  }

  async updateProfileAboutEntry(id: string, entry: Partial<InsertProfileAboutEntry>): Promise<ProfileAboutEntry | undefined> {
    const result = await db.update(profileAboutEntries).set(entry).where(eq(profileAboutEntries.id, id)).returning();
    return result[0];
  }

  async deleteProfileAboutEntry(id: string): Promise<void> {
    await db.delete(profileAboutEntries).where(eq(profileAboutEntries.id, id));
  }

  // Profile - Concepts
  async getProfileConcepts(userId: string): Promise<ProfileConcept[]> {
    return await db.select().from(profileConcepts).where(eq(profileConcepts.userId, userId));
  }

  async getProfileConcept(id: string): Promise<ProfileConcept | undefined> {
    const result = await db.select().from(profileConcepts).where(eq(profileConcepts.id, id));
    return result[0];
  }

  async createProfileConcept(entry: InsertProfileConcept): Promise<ProfileConcept> {
    const id = randomUUID();
    const result = await db.insert(profileConcepts).values({ id, ...entry }).returning();
    return result[0];
  }

  async updateProfileConcept(id: string, entry: Partial<InsertProfileConcept>): Promise<ProfileConcept | undefined> {
    const result = await db.update(profileConcepts).set(entry).where(eq(profileConcepts.id, id)).returning();
    return result[0];
  }

  async deleteProfileConcept(id: string): Promise<void> {
    await db.delete(profileConcepts).where(eq(profileConcepts.id, id));
  }

  // Profile - Limiting Beliefs
  async getProfileLimitingBeliefs(userId: string): Promise<ProfileLimitingBelief[]> {
    return await db.select().from(profileLimitingBeliefs).where(eq(profileLimitingBeliefs.userId, userId));
  }

  async getProfileLimitingBelief(id: string): Promise<ProfileLimitingBelief | undefined> {
    const result = await db.select().from(profileLimitingBeliefs).where(eq(profileLimitingBeliefs.id, id));
    return result[0];
  }

  async createProfileLimitingBelief(entry: InsertProfileLimitingBelief): Promise<ProfileLimitingBelief> {
    const id = randomUUID();
    const result = await db.insert(profileLimitingBeliefs).values({ id, ...entry }).returning();
    return result[0];
  }

  async updateProfileLimitingBelief(id: string, entry: Partial<InsertProfileLimitingBelief>): Promise<ProfileLimitingBelief | undefined> {
    const result = await db.update(profileLimitingBeliefs).set(entry).where(eq(profileLimitingBeliefs.id, id)).returning();
    return result[0];
  }

  async deleteProfileLimitingBelief(id: string): Promise<void> {
    await db.delete(profileLimitingBeliefs).where(eq(profileLimitingBeliefs.id, id));
  }

  // Journal - Learnings
  async getJournalLearnings(userId: string): Promise<JournalLearning[]> {
    return await db.select().from(journalLearnings).where(eq(journalLearnings.userId, userId));
  }

  async createJournalLearning(learning: InsertJournalLearning): Promise<JournalLearning> {
    const id = randomUUID();
    const result = await db.insert(journalLearnings).values({ id, ...learning }).returning();
    return result[0];
  }

  async updateJournalLearning(id: string, data: Partial<InsertJournalLearning>): Promise<JournalLearning | undefined> {
    const result = await db.update(journalLearnings).set(data).where(eq(journalLearnings.id, id)).returning();
    return result[0];
  }

  async deleteJournalLearning(id: string): Promise<void> {
    await db.delete(journalLearnings).where(eq(journalLearnings.id, id));
  }

  // Journal - Strategies (misma forma que Learnings)
  async getJournalStrategies(userId: string): Promise<JournalStrategy[]> {
    return await db.select().from(journalStrategies).where(eq(journalStrategies.userId, userId));
  }

  async createJournalStrategy(strategy: InsertJournalStrategy): Promise<JournalStrategy> {
    const id = randomUUID();
    const result = await db.insert(journalStrategies).values({ id, ...strategy }).returning();
    return result[0];
  }

  async updateJournalStrategy(id: string, data: Partial<InsertJournalStrategy>): Promise<JournalStrategy | undefined> {
    const result = await db.update(journalStrategies).set(data).where(eq(journalStrategies.id, id)).returning();
    return result[0];
  }

  async deleteJournalStrategy(id: string): Promise<void> {
    await db.delete(journalStrategies).where(eq(journalStrategies.id, id));
  }

  // Journal - Discoveries (misma forma que Learnings)
  async getJournalDiscoveries(userId: string): Promise<JournalDiscovery[]> {
    return await db.select().from(journalDiscoveries).where(eq(journalDiscoveries.userId, userId));
  }

  async createJournalDiscovery(discovery: InsertJournalDiscovery): Promise<JournalDiscovery> {
    const id = randomUUID();
    const result = await db.insert(journalDiscoveries).values({ id, ...discovery }).returning();
    return result[0];
  }

  async updateJournalDiscovery(id: string, data: Partial<InsertJournalDiscovery>): Promise<JournalDiscovery | undefined> {
    const result = await db.update(journalDiscoveries).set(data).where(eq(journalDiscoveries.id, id)).returning();
    return result[0];
  }

  async deleteJournalDiscovery(id: string): Promise<void> {
    await db.delete(journalDiscoveries).where(eq(journalDiscoveries.id, id));
  }

  // Journal - Me cuesta (como Learnings + nivel/estado con historial)
  async getJournalStruggles(userId: string): Promise<JournalStruggle[]> {
    return await db.select().from(journalStruggles).where(eq(journalStruggles.userId, userId)).orderBy(journalStruggles.createdAt);
  }

  async getJournalStruggle(id: string): Promise<JournalStruggle | undefined> {
    const result = await db.select().from(journalStruggles).where(eq(journalStruggles.id, id));
    return result[0];
  }

  async createJournalStruggle(struggle: InsertJournalStruggle & { status?: JournalStruggle["status"]; history?: JournalStruggle["history"] }): Promise<JournalStruggle> {
    const id = randomUUID();
    const result = await db.insert(journalStruggles).values({ id, ...struggle }).returning();
    return result[0];
  }

  async updateJournalStruggle(id: string, data: Partial<Omit<JournalStruggle, "id" | "userId" | "createdAt">>): Promise<JournalStruggle | undefined> {
    const result = await db.update(journalStruggles).set(data).where(eq(journalStruggles.id, id)).returning();
    return result[0];
  }

  async deleteJournalStruggle(id: string): Promise<void> {
    await db.delete(journalStruggles).where(eq(journalStruggles.id, id));
  }

  // Journal - Questions (misma forma que Strategies)
  async getJournalQuestions(userId: string): Promise<JournalQuestion[]> {
    return await db.select().from(journalQuestions).where(eq(journalQuestions.userId, userId));
  }

  async createJournalQuestion(question: InsertJournalQuestion): Promise<JournalQuestion> {
    const id = randomUUID();
    const result = await db.insert(journalQuestions).values({ id, ...question }).returning();
    return result[0];
  }

  async updateJournalQuestion(id: string, data: Partial<InsertJournalQuestion>): Promise<JournalQuestion | undefined> {
    const result = await db.update(journalQuestions).set(data).where(eq(journalQuestions.id, id)).returning();
    return result[0];
  }

  async deleteJournalQuestion(id: string): Promise<void> {
    await db.delete(journalQuestions).where(eq(journalQuestions.id, id));
  }

  // Journal - Tools
  async getJournalTools(userId: string): Promise<JournalTool[]> {
    return await db.select().from(journalTools).where(eq(journalTools.userId, userId));
  }

  async createJournalTool(tool: InsertJournalTool): Promise<JournalTool> {
    const id = randomUUID();
    const result = await db.insert(journalTools).values({ id, ...tool }).returning();
    return result[0];
  }

  async updateJournalTool(id: string, data: Partial<InsertJournalTool>): Promise<JournalTool | undefined> {
    const result = await db.update(journalTools).set(data).where(eq(journalTools.id, id)).returning();
    return result[0];
  }

  async deleteJournalTool(id: string): Promise<void> {
    await db.delete(journalTools).where(eq(journalTools.id, id));
  }

  // Journal - Thoughts
  async getJournalThoughts(userId: string): Promise<JournalThought[]> {
    return await db.select().from(journalThoughts).where(eq(journalThoughts.userId, userId));
  }

  async createJournalThought(thought: InsertJournalThought): Promise<JournalThought> {
    const id = randomUUID();
    const result = await db.insert(journalThoughts).values({ id, ...thought }).returning();
    return result[0];
  }

  async updateJournalThought(id: string, data: Partial<InsertJournalThought>): Promise<JournalThought | undefined> {
    const result = await db.update(journalThoughts).set(data).where(eq(journalThoughts.id, id)).returning();
    return result[0];
  }

  async deleteJournalThought(id: string): Promise<void> {
    await db.delete(journalThoughts).where(eq(journalThoughts.id, id));
  }

  // User Skills Progress
  async getUserSkillsProgress(userId: string): Promise<Array<{ id: string; skillName: string; currentXp: number; level: number; areaId: string | null }>> {
    const progress = await db.select().from(userSkillsProgress).where(eq(userSkillsProgress.userId, userId));
    return progress.map(p => ({ id: p.id, skillName: p.skillName, currentXp: p.currentXp, level: p.level, areaId: p.areaId || null }));
  }

  async upsertUserSkillsProgress(data: InsertUserSkillsProgress, userId: string): Promise<{ skillName: string; currentXp: number; level: number }> {
    const existing = await db.select().from(userSkillsProgress).where(
      and(
        eq(userSkillsProgress.userId, userId),
        eq(userSkillsProgress.skillName, data.skillName)
      )
    );

    if (existing.length > 0) {
      // Update existing
      const result = await db.update(userSkillsProgress)
        .set({ 
          currentXp: data.currentXp, 
          level: data.level,
          updatedAt: new Date()
        })
        .where(
          and(
            eq(userSkillsProgress.userId, userId),
            eq(userSkillsProgress.skillName, data.skillName)
          )
        )
        .returning();
      const p = result[0];
      return { skillName: p.skillName, currentXp: p.currentXp, level: p.level };
    } else {
      // Create new
      const id = randomUUID();
      const result = await db.insert(userSkillsProgress).values({
        id,
        userId,
        ...data
      }).returning();
      const p = result[0];
      return { skillName: p.skillName, currentXp: p.currentXp, level: p.level };
    }
  }

  // Global Skills
  async getGlobalSkills(userId: string): Promise<GlobalSkill[]> {
    return await db.select().from(globalSkills).where(eq(globalSkills.userId, userId));
  }

  async getGlobalSkillsByArea(userId: string, areaId: string): Promise<GlobalSkill[]> {
    // Get skills that belong to this area (including subskills whose parent belongs to this area)
    const allUserSkills = await this.getGlobalSkills(userId);
    const areaSkills = allUserSkills.filter(s => s.areaId === areaId);
    const areaSkillIds = new Set(areaSkills.map(s => s.id));
    // Include subskills of area skills
    const subSkills = allUserSkills.filter(s => s.parentSkillId && areaSkillIds.has(s.parentSkillId));
    const areaData = await db
      .select({ unlockedLevel: areas.unlockedLevel })
      .from(areas)
      .where(eq(areas.id, areaId));
    const levelCap = areaData[0]?.unlockedLevel;
    const scopedSkills = [...areaSkills, ...subSkills];

    if (!levelCap || levelCap < 1) {
      return scopedSkills;
    }

    return scopedSkills.map((skill) => ({
      ...skill,
      level: Math.min(Math.max(1, skill.level || 1), levelCap),
    }));
  }

  async getGlobalSkillsByProject(userId: string, projectId: string): Promise<GlobalSkill[]> {
    // Get skills that belong to this project (including subskills whose parent belongs to this project)
    const allUserSkills = await this.getGlobalSkills(userId);
    const projectSkills = allUserSkills.filter(s => s.projectId === projectId);
    const projectSkillIds = new Set(projectSkills.map(s => s.id));
    // Include subskills of project skills
    const subSkills = allUserSkills.filter(s => s.parentSkillId && projectSkillIds.has(s.parentSkillId));
    const projectData = await db
      .select({ unlockedLevel: projects.unlockedLevel })
      .from(projects)
      .where(eq(projects.id, projectId));
    const levelCap = projectData[0]?.unlockedLevel;
    const scopedSkills = [...projectSkills, ...subSkills];

    if (!levelCap || levelCap < 1) {
      return scopedSkills;
    }

    return scopedSkills.map((skill) => ({
      ...skill,
      level: Math.min(Math.max(1, skill.level || 1), levelCap),
    }));
  }

  async getGlobalSkill(id: string): Promise<GlobalSkill | undefined> {
    const result = await db.select().from(globalSkills).where(eq(globalSkills.id, id));
    return result[0];
  }

  async createGlobalSkill(skill: InsertGlobalSkill): Promise<GlobalSkill> {
    const id = randomUUID();
    console.log('[storage.createGlobalSkill] Creating with id:', id, 'skill:', skill);
    try {
      const result = await db.insert(globalSkills).values({ id, ...skill } as any).returning();
      console.log('[storage.createGlobalSkill] Created:', result[0]);
      return result[0];
    } catch (error) {
      console.error('[storage.createGlobalSkill] DB Error:', error);
      throw error;
    }
  }

  async updateGlobalSkill(id: string, skill: Partial<InsertGlobalSkill>): Promise<GlobalSkill | undefined> {
    const result = await db.update(globalSkills)
      .set({ ...skill, updatedAt: new Date() } as any)
      .where(eq(globalSkills.id, id))
      .returning();
    return result[0];
  }

  // Calculate level based on XP: a flat 100 XP per level (10 gains of 10 XP), every level.
  // Level 1: 0-99 XP, Level 2: 100-199 XP, Level 3: 200-299 XP, etc.
  // Same formula as levelFromXp in client/src/lib/skill-xp.ts.
  private calculateLevel(xp: number): number {
    return Math.floor(Math.max(0, xp) / 100) + 1;
  }

  private async getGlobalSkillLevelCap(skill: GlobalSkill): Promise<number | null> {
    let current: GlobalSkill | undefined = skill;
    const visited = new Set<string>();

    while (current) {
      if (current.areaId) {
        const areaData = await db
          .select({ unlockedLevel: areas.unlockedLevel })
          .from(areas)
          .where(eq(areas.id, current.areaId));
        return areaData[0]?.unlockedLevel ?? null;
      }

      if (current.projectId) {
        const projectData = await db
          .select({ unlockedLevel: projects.unlockedLevel })
          .from(projects)
          .where(eq(projects.id, current.projectId));
        return projectData[0]?.unlockedLevel ?? null;
      }

      if (!current.parentSkillId || visited.has(current.parentSkillId)) {
        break;
      }

      visited.add(current.parentSkillId);
      current = await this.getGlobalSkill(current.parentSkillId);
    }

    return null;
  }

  async addXpToGlobalSkill(id: string, xpAmount: number): Promise<GlobalSkill | undefined> {
    const skill = await this.getGlobalSkill(id);
    if (!skill) return undefined;

    const newXp = Math.max(0, skill.currentXp + xpAmount);
    const calculatedLevel = this.calculateLevel(newXp);
    const levelCap = await this.getGlobalSkillLevelCap(skill);
    const newLevel = levelCap && levelCap > 0
      ? Math.min(calculatedLevel, levelCap)
      : calculatedLevel;

    // Update this skill
    const updated = await db.update(globalSkills)
      .set({ currentXp: newXp, level: newLevel, updatedAt: new Date() })
      .where(eq(globalSkills.id, id))
      .returning();

    // If this is a subskill, also add XP to parent
    if (skill.parentSkillId) {
      await this.addXpToGlobalSkill(skill.parentSkillId, xpAmount);
    }

    return updated[0];
  }

  async deleteGlobalSkill(id: string): Promise<void> {
    // parent_skill_id has no FK in the DB, so subskills must be deleted explicitly
    const children = await db.select({ id: globalSkills.id }).from(globalSkills).where(eq(globalSkills.parentSkillId, id));
    for (const child of children) {
      await this.deleteGlobalSkill(child.id);
    }
    await db.delete(globalSkills).where(eq(globalSkills.id, id));
  }

  async setGoalXpGlobalSkill(id: string, goalXp: number): Promise<GlobalSkill | undefined> {
    const skill = await this.getGlobalSkill(id);
    if (!skill) return undefined;

    // Validate goalXp >= 0
    if (goalXp < 0) {
      throw new Error("goalXp must be >= 0");
    }

    // Check if auto-complete should be triggered
    const autoComplete = skill.currentXp >= goalXp && goalXp > 0;

    const updateData: any = { 
      goalXp, 
      updatedAt: new Date() 
    };

    if (autoComplete) {
      updateData.completed = true;
      updateData.completedAt = new Date();
    }

    const result = await db.update(globalSkills)
      .set(updateData)
      .where(eq(globalSkills.id, id))
      .returning();

    return result[0];
  }

  async completeGlobalSkill(id: string): Promise<GlobalSkill | undefined> {
    const skill = await this.getGlobalSkill(id);
    if (!skill) return undefined;

    // Validate that currentXp >= goalXp (if goalXp is set)
    if (skill.goalXp > 0 && skill.currentXp < skill.goalXp) {
      throw new Error(`Cannot complete skill: currentXp (${skill.currentXp}) is less than goalXp (${skill.goalXp})`);
    }

    // Validate that this skill has no incomplete subskills with goalXp defined
    if (!skill.parentSkillId) {
      // This is a parent skill - check subskills
      const subskills = await db.select()
        .from(globalSkills)
        .where(eq(globalSkills.parentSkillId, id));

      const pendingSubskills = subskills.filter(subskill => 
        subskill.goalXp && subskill.goalXp > 0 && !subskill.completed
      );

      if (pendingSubskills.length > 0) {
        const error = new Error("Completá todos los subskills primero");
        (error as any).code = "PENDING_SUBSKILLS";
        (error as any).pendingSubskills = pendingSubskills.map(s => ({ id: s.id, name: s.name }));
        throw error;
      }
    }

    const result = await db.update(globalSkills)
      .set({ completed: 1 as any, completedAt: new Date(), updatedAt: new Date() })
      .where(eq(globalSkills.id, id))
      .returning();

    return result[0];
  }

  async uncompleteGlobalSkill(id: string): Promise<GlobalSkill | undefined> {
    const skill = await this.getGlobalSkill(id);
    if (!skill) return undefined;

    const result = await db.update(globalSkills)
      .set({ completed: 0 as any, completedAt: null, updatedAt: new Date() })
      .where(eq(globalSkills.id, id))
      .returning();

    return result[0];
  }

  // Habits
  async getHabits(userId: string): Promise<Habit[]> {
    return await db.select().from(habits).where(eq(habits.userId, userId));
  }

  async getHabit(id: string): Promise<Habit | undefined> {
    const result = await db.select().from(habits).where(eq(habits.id, id));
    return result[0];
  }

  async createHabit(habit: InsertHabit): Promise<Habit> {
    const id = randomUUID();
    const safeData = {
      ...habit,
      scheduledDays: Array.isArray(habit.scheduledDays) ? habit.scheduledDays : [0,1,2,3,4,5,6]
    };
    const result = await db.insert(habits).values({ id, ...safeData } as any).returning();
    return result[0];
  }

  async updateHabit(id: string, habit: Partial<InsertHabit>): Promise<Habit | undefined> {
    const safeData = {
      ...habit,
      scheduledDays: habit.scheduledDays ? (Array.isArray(habit.scheduledDays) ? habit.scheduledDays : [0,1,2,3,4,5,6]) : undefined,
      updatedAt: new Date()
    };
    const result = await db.update(habits)
      .set(safeData as any)
      .where(eq(habits.id, id))
      .returning();
    return result[0];
  }

  async deleteHabit(id: string): Promise<void> {
    await db.delete(habits).where(eq(habits.id, id));
  }

  // Habit Records
  async getHabitRecords(habitId: string, startDate: string, endDate: string): Promise<HabitRecord[]> {
    const { gte, lte } = await import("drizzle-orm");
    return await db.select().from(habitRecords).where(
      and(
        eq(habitRecords.habitId, habitId),
        gte(habitRecords.date, startDate),
        lte(habitRecords.date, endDate)
      )
    );
  }

  async getHabitRecordByDate(habitId: string, date: string): Promise<HabitRecord | undefined> {
    const result = await db.select().from(habitRecords).where(
      and(
        eq(habitRecords.habitId, habitId),
        eq(habitRecords.date, date)
      )
    );
    return result[0];
  }

  async upsertHabitRecord(habitId: string, userId: string, date: string, completed: 0 | 1): Promise<HabitRecord> {
    const existing = await this.getHabitRecordByDate(habitId, date);
    
    if (existing) {
      const result = await db.update(habitRecords)
        .set({ completed })
        .where(eq(habitRecords.id, existing.id))
        .returning();
      return result[0];
    } else {
      const id = randomUUID();
      const result = await db.insert(habitRecords)
        .values({ id, habitId, userId, date, completed })
        .returning();
      return result[0];
    }
  }

  async deleteHabitRecord(id: string): Promise<void> {
    await db.delete(habitRecords).where(eq(habitRecords.id, id));
  }

  // Space-Repetition Practices
  async getSpaceRepetitionPractices(userId: string): Promise<SpaceRepetitionPractice[]> {
    return await db.select().from(spaceRepetitionPractices)
      .where(eq(spaceRepetitionPractices.userId, userId));
  }

  async getSpaceRepetitionPractice(id: string): Promise<SpaceRepetitionPractice | undefined> {
    const result = await db.select().from(spaceRepetitionPractices)
      .where(eq(spaceRepetitionPractices.id, id));
    return result[0];
  }

  async createSpaceRepetitionPractice(practice: InsertSpaceRepetitionPractice & { userId: string }): Promise<SpaceRepetitionPractice> {
    const id = randomUUID();
    // createdAt/updatedAt se fijan acá en vez de dejarlos en el default de la columna: el default
    // usa NOW() de Postgres casteado a una columna sin timezone, y ese cast lo hace con el
    // timezone de la sesión de la base (no UTC) — el valor guardado queda corrido varias horas
    // hacia el futuro. Pasar un Date de JS explícito evita ese cast y guarda el instante real.
    const now = new Date();
    const safeData = {
      ...practice,
      completedIntervals: Array.isArray(practice.completedIntervals) ? practice.completedIntervals : [] as any,
      completedIntervalsL2: Array.isArray(practice.completedIntervalsL2) ? practice.completedIntervalsL2 : [] as any,
      level: practice.level || 1,
      createdAt: now,
      updatedAt: now,
    };
    const result = await db.insert(spaceRepetitionPractices)
      .values({ id, ...safeData } as any)
      .returning();
    return result[0];
  }

  async updateSpaceRepetitionPractice(id: string, practice: Partial<InsertSpaceRepetitionPractice>): Promise<SpaceRepetitionPractice | undefined> {
    const safeData = {
      ...practice,
      completedIntervals: practice.completedIntervals ? JSON.stringify(Array.isArray(practice.completedIntervals) ? practice.completedIntervals : []) : undefined,
      completedIntervalsL2: practice.completedIntervalsL2 ? JSON.stringify(Array.isArray(practice.completedIntervalsL2) ? practice.completedIntervalsL2 : []) : undefined,
      lostIntervals: practice.lostIntervals ? JSON.stringify(Array.isArray(practice.lostIntervals) ? practice.lostIntervals : []) : undefined,
      lastConfirmedAt: practice.lastConfirmedAt !== undefined
        ? (practice.lastConfirmedAt ? new Date(practice.lastConfirmedAt as unknown as string) : null)
        : undefined,
      updatedAt: new Date()
    };
    const result = await db.update(spaceRepetitionPractices)
      .set(safeData as any)
      .where(eq(spaceRepetitionPractices.id, id))
      .returning();
    return result[0];
  }

  async deleteSpaceRepetitionPractice(id: string): Promise<void> {
    await db.delete(spaceRepetitionPractices).where(eq(spaceRepetitionPractices.id, id));
  }

  // Book Reading Tracker
  async getBooks(userId: string): Promise<Book[]> {
    return await db.select().from(booksLibrary)
      .where(eq(booksLibrary.userId, userId));
  }

  async getBook(id: string): Promise<Book | undefined> {
    const result = await db.select().from(booksLibrary)
      .where(eq(booksLibrary.id, id));
    return result[0];
  }

  async createBook(book: InsertBook & { userId: string }): Promise<Book> {
    const id = randomUUID();
    const safeData = {
      ...book,
      goalDays: Array.isArray(book.goalDays) ? book.goalDays : [0, 1, 2, 3, 4, 5]
    };
    const result = await db.insert(booksLibrary)
      .values({ id, ...safeData } as any)
      .returning();
    return result[0];
  }

  async updateBook(id: string, book: Partial<InsertBook>): Promise<Book | undefined> {
    const safeData = {
      ...book,
      goalDays: book.goalDays ? (Array.isArray(book.goalDays) ? book.goalDays : [0, 1, 2, 3, 4, 5]) : undefined,
      updatedAt: new Date()
    };
    const result = await db.update(booksLibrary)
      .set(safeData as any)
      .where(eq(booksLibrary.id, id))
      .returning();
    return result[0];
  }

  async deleteBook(id: string): Promise<void> {
    await db.delete(booksLibrary).where(eq(booksLibrary.id, id));
  }

  // Book Reading Sessions
  async getBookSessions(bookId: string): Promise<BookReadingSession[]> {
    return await db.select().from(bookReadingSessions)
      .where(eq(bookReadingSessions.bookId, bookId));
  }

  async getBookSessionsByDate(bookId: string, date: string): Promise<BookReadingSession[]> {
    return await db.select().from(bookReadingSessions)
      .where(and(eq(bookReadingSessions.bookId, bookId), eq(bookReadingSessions.date, date)));
  }

  async createBookSession(session: InsertBookReadingSession): Promise<BookReadingSession> {
    const id = randomUUID();
    const result = await db.insert(bookReadingSessions)
      .values({ id, ...session } as any)
      .returning();
    return result[0];
  }

  async deleteBookSession(id: string): Promise<void> {
    await db.delete(bookReadingSessions).where(eq(bookReadingSessions.id, id));
  }

  // Biblioteca (book wishlist)
  async getBookWishlist(userId: string): Promise<BookWishlistItem[]> {
    return await db.select().from(bookWishlist)
      .where(eq(bookWishlist.userId, userId));
  }

  async getBookWishlistItem(id: string): Promise<BookWishlistItem | undefined> {
    const result = await db.select().from(bookWishlist)
      .where(eq(bookWishlist.id, id));
    return result[0];
  }

  async createBookWishlistItem(item: InsertBookWishlistItem & { userId: string }): Promise<BookWishlistItem> {
    const id = randomUUID();
    const result = await db.insert(bookWishlist)
      .values({ id, ...item } as any)
      .returning();
    return result[0];
  }

  async updateBookWishlistItem(id: string, item: Partial<InsertBookWishlistItem>): Promise<BookWishlistItem | undefined> {
    const result = await db.update(bookWishlist)
      .set({ ...item, updatedAt: new Date() } as any)
      .where(eq(bookWishlist.id, id))
      .returning();
    return result[0];
  }

  async deleteBookWishlistItem(id: string): Promise<void> {
    await db.delete(bookWishlist).where(eq(bookWishlist.id, id));
  }

  // Financial Goals Tracker
  async getFinancialGoals(userId: string): Promise<FinancialGoal[]> {
    return await db.select().from(financialGoals)
      .where(eq(financialGoals.userId, userId));
  }

  async getFinancialGoal(id: string): Promise<FinancialGoal | undefined> {
    const result = await db.select().from(financialGoals)
      .where(eq(financialGoals.id, id));
    return result[0];
  }

  async createFinancialGoal(goal: InsertFinancialGoal & { userId: string }): Promise<FinancialGoal> {
    const id = randomUUID();
    const result = await db.insert(financialGoals)
      .values({ id, ...goal } as any)
      .returning();
    return result[0];
  }

  async updateFinancialGoal(id: string, goal: Partial<InsertFinancialGoal>): Promise<FinancialGoal | undefined> {
    const result = await db.update(financialGoals)
      .set({ ...goal, updatedAt: new Date() } as any)
      .where(eq(financialGoals.id, id))
      .returning();
    return result[0];
  }

  async deleteFinancialGoal(id: string): Promise<void> {
    await db.delete(financialGoals).where(eq(financialGoals.id, id));
  }

  // Budget Quarters (Presupuesto)
  async getBudgetQuarters(userId: string): Promise<BudgetQuarter[]> {
    return await db.select().from(budgetQuarters)
      .where(eq(budgetQuarters.userId, userId));
  }

  async getBudgetQuarter(id: string): Promise<BudgetQuarter | undefined> {
    const result = await db.select().from(budgetQuarters)
      .where(eq(budgetQuarters.id, id));
    return result[0];
  }

  async createBudgetQuarter(quarter: InsertBudgetQuarter & { userId: string }): Promise<BudgetQuarter> {
    const id = randomUUID();
    const result = await db.insert(budgetQuarters)
      .values({ id, ...quarter } as any)
      .returning();
    return result[0];
  }

  async updateBudgetQuarter(id: string, quarter: Partial<InsertBudgetQuarter>): Promise<BudgetQuarter | undefined> {
    const result = await db.update(budgetQuarters)
      .set({ ...quarter } as any)
      .where(eq(budgetQuarters.id, id))
      .returning();
    return result[0];
  }

  async deleteBudgetQuarter(id: string): Promise<void> {
    await db.delete(budgetQuarters).where(eq(budgetQuarters.id, id));
  }

  // Budget Categories (Presupuesto por categorías)
  async getBudgetCategories(userId: string): Promise<BudgetCategory[]> {
    return await db.select().from(budgetCategories)
      .where(eq(budgetCategories.userId, userId));
  }

  async getBudgetCategory(id: string): Promise<BudgetCategory | undefined> {
    const result = await db.select().from(budgetCategories)
      .where(eq(budgetCategories.id, id));
    return result[0];
  }

  async createBudgetCategory(category: InsertBudgetCategory & { userId: string }): Promise<BudgetCategory> {
    const id = randomUUID();
    const result = await db.insert(budgetCategories)
      .values({ id, ...category } as any)
      .returning();
    return result[0];
  }

  async updateBudgetCategory(id: string, category: Partial<InsertBudgetCategory>): Promise<BudgetCategory | undefined> {
    const result = await db.update(budgetCategories)
      .set({ ...category, updatedAt: new Date() } as any)
      .where(eq(budgetCategories.id, id))
      .returning();
    return result[0];
  }

  async deleteBudgetCategory(id: string): Promise<void> {
    await db.delete(budgetCategories).where(eq(budgetCategories.id, id));
  }

  // Income Sources (Ingresos activos / pasivos)
  async getIncomeSources(userId: string): Promise<IncomeSource[]> {
    return await db.select().from(incomeSources)
      .where(eq(incomeSources.userId, userId));
  }

  async getIncomeSource(id: string): Promise<IncomeSource | undefined> {
    const result = await db.select().from(incomeSources)
      .where(eq(incomeSources.id, id));
    return result[0];
  }

  async createIncomeSource(source: InsertIncomeSource & { userId: string }): Promise<IncomeSource> {
    const id = randomUUID();
    const result = await db.insert(incomeSources)
      .values({ id, ...source } as any)
      .returning();
    return result[0];
  }

  async updateIncomeSource(id: string, source: Partial<InsertIncomeSource>): Promise<IncomeSource | undefined> {
    const result = await db.update(incomeSources)
      .set({ ...source, updatedAt: new Date() } as any)
      .where(eq(incomeSources.id, id))
      .returning();
    return result[0];
  }

  async deleteIncomeSource(id: string): Promise<void> {
    await db.delete(incomeSources).where(eq(incomeSources.id, id));
  }

  // Dollar Rates (cotización del dólar por mes)
  async getDollarRates(userId: string): Promise<DollarRate[]> {
    return await db.select().from(dollarRates)
      .where(eq(dollarRates.userId, userId));
  }

  async getDollarRate(id: string): Promise<DollarRate | undefined> {
    const result = await db.select().from(dollarRates)
      .where(eq(dollarRates.id, id));
    return result[0];
  }

  async createDollarRate(rate: InsertDollarRate & { userId: string }): Promise<DollarRate> {
    const id = randomUUID();
    const result = await db.insert(dollarRates)
      .values({ id, ...rate } as any)
      .returning();
    return result[0];
  }

  async updateDollarRate(id: string, rate: Partial<InsertDollarRate>): Promise<DollarRate | undefined> {
    const result = await db.update(dollarRates)
      .set({ ...rate, updatedAt: new Date() } as any)
      .where(eq(dollarRates.id, id))
      .returning();
    return result[0];
  }

  // Personal Incomes (ingresos personales)
  async getPersonalIncomes(userId: string): Promise<PersonalIncome[]> {
    return await db.select().from(personalIncomes)
      .where(eq(personalIncomes.userId, userId));
  }

  async getPersonalIncome(id: string): Promise<PersonalIncome | undefined> {
    const result = await db.select().from(personalIncomes)
      .where(eq(personalIncomes.id, id));
    return result[0];
  }

  async createPersonalIncome(income: InsertPersonalIncome & { userId: string }): Promise<PersonalIncome> {
    const id = randomUUID();
    const result = await db.insert(personalIncomes)
      .values({ id, ...income } as any)
      .returning();
    return result[0];
  }

  async updatePersonalIncome(id: string, income: Partial<InsertPersonalIncome>): Promise<PersonalIncome | undefined> {
    const result = await db.update(personalIncomes)
      .set({ ...income, updatedAt: new Date() } as any)
      .where(eq(personalIncomes.id, id))
      .returning();
    return result[0];
  }

  async deletePersonalIncome(id: string): Promise<void> {
    await db.delete(personalIncomes).where(eq(personalIncomes.id, id));
  }

  // Saving Missions (estrategias de ahorro)
  async getSavingMissions(userId: string): Promise<SavingMission[]> {
    return await db.select().from(savingMissions)
      .where(eq(savingMissions.userId, userId))
      .orderBy(savingMissions.createdAt);
  }

  async getSavingMission(id: string): Promise<SavingMission | undefined> {
    const result = await db.select().from(savingMissions)
      .where(eq(savingMissions.id, id));
    return result[0];
  }

  async createSavingMission(mission: InsertSavingMission & { userId: string }): Promise<SavingMission> {
    const id = randomUUID();
    const result = await db.insert(savingMissions)
      .values({ id, ...mission } as any)
      .returning();
    return result[0];
  }

  async updateSavingMission(id: string, mission: Partial<InsertSavingMission>): Promise<SavingMission | undefined> {
    const result = await db.update(savingMissions)
      .set({ ...mission, updatedAt: new Date() } as any)
      .where(eq(savingMissions.id, id))
      .returning();
    return result[0];
  }

  async deleteSavingMission(id: string): Promise<void> {
    await db.delete(savingMissions).where(eq(savingMissions.id, id));
  }

  // Preguntas (question problems + chained items)
  async getQuestionProblems(userId: string): Promise<QuestionProblemWithItems[]> {
    const problems = await db.select().from(questionProblems)
      .where(eq(questionProblems.userId, userId))
      .orderBy(asc(questionProblems.createdAt));
    if (problems.length === 0) return [];
    const items = await db.select().from(questionItems)
      .where(eq(questionItems.userId, userId))
      .orderBy(asc(questionItems.createdAt));
    const byProblem = new Map<string, QuestionItem[]>();
    for (const it of items) {
      const list = byProblem.get(it.problemId) ?? [];
      list.push(it);
      byProblem.set(it.problemId, list);
    }
    return problems.map((p) => ({ ...p, items: byProblem.get(p.id) ?? [] }));
  }

  async getQuestionProblem(id: string): Promise<QuestionProblem | undefined> {
    const result = await db.select().from(questionProblems).where(eq(questionProblems.id, id));
    return result[0];
  }

  async createQuestionProblem(problem: InsertQuestionProblem & { userId: string }): Promise<QuestionProblem> {
    const id = randomUUID();
    const result = await db.insert(questionProblems)
      .values({ id, ...problem } as any)
      .returning();
    return result[0];
  }

  async updateQuestionProblem(id: string, patch: Partial<Pick<QuestionProblem, "text" | "goal" | "foundAt">>): Promise<QuestionProblem | undefined> {
    const result = await db.update(questionProblems)
      .set({ ...patch, updatedAt: new Date() } as any)
      .where(eq(questionProblems.id, id))
      .returning();
    return result[0];
  }

  async deleteQuestionProblem(id: string): Promise<void> {
    await db.delete(questionProblems).where(eq(questionProblems.id, id));
  }

  async getQuestionItem(id: string): Promise<QuestionItem | undefined> {
    const result = await db.select().from(questionItems).where(eq(questionItems.id, id));
    return result[0];
  }

  async createQuestionItem(item: InsertQuestionItem & { userId: string }): Promise<QuestionItem> {
    const id = randomUUID();
    const result = await db.insert(questionItems)
      .values({ id, ...item } as any)
      .returning();
    return result[0];
  }

  async updateQuestionItem(id: string, patch: Partial<Pick<InsertQuestionItem, "question" | "answer" | "action">>): Promise<QuestionItem | undefined> {
    const result = await db.update(questionItems)
      .set({ ...patch, updatedAt: new Date() } as any)
      .where(eq(questionItems.id, id))
      .returning();
    return result[0];
  }

  async deleteQuestionItem(id: string): Promise<void> {
    await db.delete(questionItems).where(eq(questionItems.id, id));
  }

  // Rewiring Trackers
  async getRewiringTrackers(userId: string): Promise<RewiringTracker[]> {
    return await db.select().from(rewiringTrackers).where(eq(rewiringTrackers.userId, userId));
  }

  async getRewiringTracker(id: string): Promise<RewiringTracker | undefined> {
    const result = await db.select().from(rewiringTrackers).where(eq(rewiringTrackers.id, id));
    return result[0];
  }

  async getRewiringTrackerRecords(trackerId: string): Promise<RewiringTrackerRecord[]> {
    return await db.select().from(rewiringTrackerRecords).where(eq(rewiringTrackerRecords.trackerId, trackerId)).orderBy(asc(rewiringTrackerRecords.timestamp));
  }

  async createRewiringTracker(tracker: InsertRewiringTracker & { userId: string; id?: string; history?: Array<{ timestamp: string | Date }> }): Promise<RewiringTracker> {
    const id = tracker.id || randomUUID();
    const initialCount = typeof tracker.count === "number"
      ? tracker.count
      : Array.isArray(tracker.history)
        ? tracker.history.length
        : 0;
    const result = await db.insert(rewiringTrackers).values({
      id,
      userId: tracker.userId,
      name: tracker.name,
      count: initialCount,
      targetLevel: tracker.targetLevel ?? null,
      timesPerDay: tracker.timesPerDay ?? null,
      minutesPerRep: tracker.minutesPerRep ?? null,
      areaId: tracker.areaId ?? null,
      projectId: tracker.projectId ?? null,
      skillId: tracker.skillId ?? null,
      skillIds: Array.isArray(tracker.skillIds) ? tracker.skillIds : [],
      bodyLinks: Array.isArray(tracker.bodyLinks) ? tracker.bodyLinks : [],
      habitId: tracker.habitId ?? null,
      startDate: tracker.startDate ?? new Date(),
      archivedAt: tracker.archivedAt ?? null,
    } as any).returning();

    if (Array.isArray(tracker.history) && tracker.history.length > 0) {
      for (const entry of tracker.history) {
        await db.insert(rewiringTrackerRecords).values({
          id: randomUUID(),
          trackerId: id,
          userId: tracker.userId,
          timestamp: entry.timestamp instanceof Date ? entry.timestamp : new Date(entry.timestamp),
        } as any);
      }
    }

    return result[0];
  }

  async updateRewiringTracker(id: string, tracker: Partial<InsertRewiringTracker>): Promise<RewiringTracker | undefined> {
    const result = await db.update(rewiringTrackers)
      .set({ ...tracker, updatedAt: new Date() } as any)
      .where(eq(rewiringTrackers.id, id))
      .returning();
    return result[0];
  }

  async deleteRewiringTracker(id: string): Promise<void> {
    await db.delete(rewiringTrackers).where(eq(rewiringTrackers.id, id));
  }

  async recordRewiringTrackerAction(trackerId: string, userId: string, date: string): Promise<{ tracker: RewiringTracker; record: RewiringTrackerRecord }> {
    const tracker = await this.getRewiringTracker(trackerId);
    if (!tracker) {
      throw new Error("Tracker not found");
    }

    const recordId = randomUUID();
    const [record] = await db.insert(rewiringTrackerRecords).values({
      id: recordId,
      trackerId,
      userId,
      timestamp: new Date(),
      date,
    } as any).returning();

    // Classic mode: every action bumps count by 1, same as before. "Veces por día" mode:
    // count only bumps once the day's full quota of reps is reached (level-up per completed
    // day), so we need today's rep tally including the record just inserted above.
    let newCount = (tracker.count || 0) + 1;
    if (tracker.timesPerDay && tracker.timesPerDay >= 1) {
      const records = await this.getRewiringTrackerRecords(trackerId);
      const repsToday = records.filter((r) => (r.date ?? "") === date).length;
      newCount = repsToday === tracker.timesPerDay ? (tracker.count || 0) + 1 : (tracker.count || 0);
    }

    const [updatedTracker] = await db.update(rewiringTrackers)
      .set({ count: newCount, updatedAt: new Date() } as any)
      .where(eq(rewiringTrackers.id, trackerId))
      .returning();

    return { tracker: updatedTracker, record };
  }

  async archiveRewiringTracker(id: string): Promise<RewiringTracker | undefined> {
    const result = await db.update(rewiringTrackers)
      .set({ archivedAt: new Date(), updatedAt: new Date() } as any)
      .where(eq(rewiringTrackers.id, id))
      .returning();
    return result[0];
  }

  // Evidence Board (Diario de pistas)
  async getEvidenceBoard(userId: string): Promise<EvidenceBoardRow | undefined> {
    const result = await db.select().from(evidenceBoards).where(eq(evidenceBoards.userId, userId)).limit(1);
    return result[0];
  }

  async upsertEvidenceBoard(userId: string, state: unknown): Promise<EvidenceBoardRow> {
    const existing = await db.select().from(evidenceBoards).where(eq(evidenceBoards.userId, userId)).limit(1);
    if (existing[0]) {
      const result = await db.update(evidenceBoards)
        .set({ state: state as any, updatedAt: new Date() })
        .where(eq(evidenceBoards.userId, userId))
        .returning();
      return result[0];
    }
    const result = await db.insert(evidenceBoards)
      .values({ userId, state: state as any, updatedAt: new Date() } as any)
      .returning();
    return result[0];
  }

  // Objetivos (corto / mediano / largo plazo)
  async getAllLifeGoals(userId: string): Promise<LifeGoalsRow[]> {
    return db.select().from(lifeGoals).where(eq(lifeGoals.userId, userId));
  }

  async getLifeGoals(userId: string, sourceType: "area" | "project", sourceId: string): Promise<LifeGoalsRow | undefined> {
    const id = `${userId}:${sourceType}:${sourceId}`;
    const result = await db.select().from(lifeGoals).where(eq(lifeGoals.id, id)).limit(1);
    return result[0];
  }

  async upsertLifeGoals(userId: string, sourceType: "area" | "project", sourceId: string, data: { shortTerm: LifeGoalItem[]; mediumTerm: LifeGoalItem[]; longTerm: LifeGoalItem[]; completed: CompletedLifeGoal[] }): Promise<LifeGoalsRow> {
    const id = `${userId}:${sourceType}:${sourceId}`;
    const result = await db.insert(lifeGoals)
      .values({ id, userId, sourceType, sourceId, shortTerm: data.shortTerm, mediumTerm: data.mediumTerm, longTerm: data.longTerm, completed: data.completed, updatedAt: new Date() })
      .onConflictDoUpdate({
        target: lifeGoals.id,
        set: { shortTerm: data.shortTerm, mediumTerm: data.mediumTerm, longTerm: data.longTerm, completed: data.completed, updatedAt: new Date() },
      })
      .returning();
    return result[0];
  }

  // Meal Tracker (Mi Día)
  async getMealTrackerDay(userId: string, date: string): Promise<MealTrackerDay | undefined> {
    const id = `${userId}:${date}`;
    const result = await db.select().from(mealTrackerDays).where(eq(mealTrackerDays.id, id)).limit(1);
    return result[0];
  }

  async getMealTrackerDaysInRange(userId: string, startDate: string, endDate: string): Promise<MealTrackerDay[]> {
    return await db.select().from(mealTrackerDays).where(
      and(
        eq(mealTrackerDays.userId, userId),
        gte(mealTrackerDays.date, startDate),
        lte(mealTrackerDays.date, endDate),
      )
    );
  }

  async upsertMealTrackerDay(userId: string, date: string, data: Partial<Pick<InsertMealTrackerDay, "meals" | "regCelebrated" | "celebrated">>): Promise<MealTrackerDay> {
    const id = `${userId}:${date}`;
    const existing = await db.select().from(mealTrackerDays).where(eq(mealTrackerDays.id, id)).limit(1);

    if (existing[0]) {
      const result = await db.update(mealTrackerDays)
        .set({ ...data, updatedAt: new Date() } as any)
        .where(eq(mealTrackerDays.id, id))
        .returning();
      return result[0];
    }

    const now = new Date();
    const result = await db.insert(mealTrackerDays)
      .values({
        id,
        userId,
        date,
        meals: data.meals ?? {},
        regCelebrated: data.regCelebrated ?? {},
        celebrated: data.celebrated ?? false,
        createdAt: now,
        updatedAt: now,
      } as any)
      .returning();
    return result[0];
  }

  async getMealTrackerCustomOptions(userId: string): Promise<MealTrackerCustomOption[]> {
    return await db.select().from(mealTrackerCustomOptions).where(eq(mealTrackerCustomOptions.userId, userId));
  }

  async createMealTrackerCustomOption(option: InsertMealTrackerCustomOption & { userId: string }): Promise<MealTrackerCustomOption> {
    const id = randomUUID();
    const result = await db.insert(mealTrackerCustomOptions).values({ id, ...option } as any).returning();
    return result[0];
  }

  async deleteMealTrackerCustomOption(userId: string, mealKind: string, categoryKey: string, name: string): Promise<void> {
    await db.delete(mealTrackerCustomOptions).where(
      and(
        eq(mealTrackerCustomOptions.userId, userId),
        eq(mealTrackerCustomOptions.mealKind, mealKind as "main" | "light"),
        eq(mealTrackerCustomOptions.categoryKey, categoryKey),
        eq(mealTrackerCustomOptions.name, name)
      )
    );
  }

  async getMealTrackerDishes(userId: string): Promise<MealTrackerDish[]> {
    return await db.select().from(mealTrackerDishes).where(eq(mealTrackerDishes.userId, userId));
  }

  async createMealTrackerDish(dish: InsertMealTrackerDish & { userId: string }): Promise<MealTrackerDish> {
    const id = randomUUID();
    const result = await db.insert(mealTrackerDishes).values({ id, ...dish } as any).returning();
    return result[0];
  }

  async deleteMealTrackerDish(userId: string, id: string): Promise<void> {
    await db.delete(mealTrackerDishes).where(
      and(eq(mealTrackerDishes.userId, userId), eq(mealTrackerDishes.id, id))
    );
  }

  async getMealTrackerMeta(userId: string): Promise<MealTrackerMeta | undefined> {
    const result = await db.select().from(mealTrackerMeta).where(eq(mealTrackerMeta.userId, userId)).limit(1);
    return result[0];
  }

  async upsertMealTrackerMeta(userId: string, data: { streak: number; lastCompleteDate: string }): Promise<MealTrackerMeta> {
    const existing = await db.select().from(mealTrackerMeta).where(eq(mealTrackerMeta.userId, userId)).limit(1);
    if (existing[0]) {
      const result = await db.update(mealTrackerMeta)
        .set({ ...data, updatedAt: new Date() })
        .where(eq(mealTrackerMeta.userId, userId))
        .returning();
      return result[0];
    }
    const result = await db.insert(mealTrackerMeta)
      .values({ userId, ...data, updatedAt: new Date() } as any)
      .returning();
    return result[0];
  }

  // Body Progress (Fuerza/Flexibilidad)
  async getBodyProgress(userId: string): Promise<BodyProgressRow[]> {
    return await db.select().from(bodyProgress).where(eq(bodyProgress.userId, userId));
  }

  async upsertBodyProgress(row: InsertBodyProgress): Promise<BodyProgressRow> {
    const existing = await db.select().from(bodyProgress).where(eq(bodyProgress.id, row.id)).limit(1);

    if (existing[0]) {
      const result = await db.update(bodyProgress)
        .set({ lvl: row.lvl, val: row.val, updatedAt: new Date() })
        .where(eq(bodyProgress.id, row.id))
        .returning();
      return result[0];
    }

    const result = await db.insert(bodyProgress).values(row as any).returning();
    return result[0];
  }

  // Today Task Slots (franja horaria de tareas de "Hoy": mañana/mediodía/tarde/noche)
  async getTodayTaskSlots(userId: string, date: string): Promise<TodayTaskSlot[]> {
    return await db.select().from(todayTaskSlots).where(
      and(eq(todayTaskSlots.userId, userId), eq(todayTaskSlots.date, date))
    );
  }

  // Próximo sortOrder disponible al final de una franja (date, slot): así una tarea recién
  // asignada/movida siempre aparece al final, en vez de desordenar lo que ya había.
  async getNextTodayTaskSlotOrder(userId: string, date: string, slot: TodayTaskSlot["slot"]): Promise<number> {
    const siblings = await db.select().from(todayTaskSlots).where(
      and(eq(todayTaskSlots.userId, userId), eq(todayTaskSlots.date, date), eq(todayTaskSlots.slot, slot))
    );
    return siblings.reduce((max, s) => Math.max(max, s.sortOrder ?? -1), -1) + 1;
  }

  // sortOrder no lo pasa el caller: siempre lo calcula esta función (al final de la franja
  // destino), así que no forma parte de lo que se le exige a quien llama.
  // Primer sortOrder de una franja (uno menos que el menor actual): para agregar una tarea "al
  // principio" de la franja en vez de al final.
  async getFirstTodayTaskSlotOrder(userId: string, date: string, slot: TodayTaskSlot["slot"]): Promise<number> {
    const siblings = await db.select().from(todayTaskSlots).where(
      and(eq(todayTaskSlots.userId, userId), eq(todayTaskSlots.date, date), eq(todayTaskSlots.slot, slot))
    );
    return siblings.reduce((min, s) => Math.min(min, s.sortOrder ?? 0), 0) - 1;
  }

  // sortOrder no lo pasa el caller: siempre lo calcula esta función (al final de la franja
  // destino, o al principio si position = "start"), así que no forma parte de lo que se le
  // exige a quien llama.
  async upsertTodayTaskSlot(row: Omit<InsertTodayTaskSlot, "sortOrder">, position: "start" | "end" = "end"): Promise<TodayTaskSlot> {
    const id = `${row.userId}:${row.date}:${row.taskType}:${row.taskId}`;
    const existing = await db.select().from(todayTaskSlots).where(eq(todayTaskSlots.id, id)).limit(1);
    const orderFor = () => position === "start"
      ? this.getFirstTodayTaskSlotOrder(row.userId, row.date, row.slot)
      : this.getNextTodayTaskSlotOrder(row.userId, row.date, row.slot);

    if (existing[0]) {
      // Solo se reasigna el sortOrder cuando la franja realmente cambia; si se vuelve a
      // guardar la misma franja, conserva su posición actual.
      const sortOrder = existing[0].slot === row.slot
        ? existing[0].sortOrder
        : await orderFor();
      const result = await db.update(todayTaskSlots)
        .set({ slot: row.slot, sortOrder, updatedAt: new Date() })
        .where(eq(todayTaskSlots.id, id))
        .returning();
      return result[0];
    }

    const sortOrder = await orderFor();
    const result = await db.insert(todayTaskSlots).values({ id, ...row, sortOrder }).returning();
    return result[0];
  }

  async deleteTodayTaskSlot(userId: string, date: string, taskType: string, taskId: string): Promise<void> {
    const id = `${userId}:${date}:${taskType}:${taskId}`;
    await db.delete(todayTaskSlots).where(eq(todayTaskSlots.id, id));
  }

  // Reordena de una sola vez todas las tareas de una franja (date, slot) al orden que manda
  // el front, que ya conoce el orden visual completo — incluida la actividad que todavía no
  // tiene fila propia acá (hábitos con franja "por defecto", extra confirmada según la hora).
  // Antes esto intercambiaba sortOrder contra el vecino en la tabla, pero eso no hacía nada
  // con esos ítems sin fila (no había qué reordenar), así que "mover arriba/abajo" quedaba
  // roto para cualquier tarea sin franja asignada a mano. Acá simplemente se renumera 0..n-1
  // en el orden recibido, creando la fila que haga falta (con la franja dada) en el camino.
  async reorderTodayTaskSlotBucket(
    userId: string,
    date: string,
    slot: TodayTaskSlot["slot"],
    order: { taskType: TodayTaskSlot["taskType"]; taskId: string }[]
  ): Promise<void> {
    await Promise.all(
      order.map(async (item, i) => {
        const id = `${userId}:${date}:${item.taskType}:${item.taskId}`;
        const existing = await db.select().from(todayTaskSlots).where(eq(todayTaskSlots.id, id)).limit(1);
        if (existing[0]) {
          if (existing[0].sortOrder === i && existing[0].slot === slot) return;
          await db.update(todayTaskSlots).set({ sortOrder: i, slot, updatedAt: new Date() }).where(eq(todayTaskSlots.id, id));
        } else {
          await db.insert(todayTaskSlots).values({ id, userId, date, taskType: item.taskType, taskId: item.taskId, slot, sortOrder: i });
        }
      })
    );
  }

  // Ubica una tarea ya hecha (p.ej. un nodo sin fecha recién confirmado) justo antes de la
  // primera tarea pendiente de la franja, así lo hecho queda arriba y lo pendiente al final sin
  // mover nada de lo que ya estaba. Si no hay pendientes, queda al final. tzOffsetMinutes es el
  // getTimezoneOffset() del cliente: hace falta para saber en qué día local cae la última
  // confirmación de una práctica (solo se guarda el instante).
  async insertTodayTaskSlotBeforePending(
    row: Omit<InsertTodayTaskSlot, "sortOrder">,
    tzOffsetMinutes: number
  ): Promise<TodayTaskSlot[]> {
    const siblings = (await this.getTodayTaskSlots(row.userId, row.date))
      .filter((s) => s.slot === row.slot && !(s.taskType === row.taskType && s.taskId === row.taskId))
      .sort((a, b) => (a.sortOrder - b.sortOrder) || (new Date(a.updatedAt).getTime() - new Date(b.updatedAt).getTime()));

    const idsOf = (type: string) => siblings.filter((s) => s.taskType === type).map((s) => s.taskId);
    const doneKeys = new Set<string>();
    const manualIds = idsOf("manual");
    if (manualIds.length) {
      (await db.select().from(manualTodayTasks).where(inArray(manualTodayTasks.id, manualIds)))
        .forEach((t) => { if (t.done === 1) doneKeys.add(`manual:${t.id}`); });
    }
    const nodeIds = idsOf("node");
    if (nodeIds.length) {
      (await db.select({ id: skills.id, status: skills.status }).from(skills).where(inArray(skills.id, nodeIds)))
        .forEach((s) => { if (s.status === "mastered") doneKeys.add(`node:${s.id}`); });
    }
    const habitIds = idsOf("habit");
    if (habitIds.length) {
      (await db.select().from(habitRecords).where(and(
        eq(habitRecords.userId, row.userId), eq(habitRecords.date, row.date), inArray(habitRecords.habitId, habitIds)
      ))).forEach((r) => { if (r.completed === 1) doneKeys.add(`habit:${r.habitId}`); });
    }
    const practiceIds = idsOf("practice");
    if (practiceIds.length) {
      (await db.select().from(spaceRepetitionPractices).where(inArray(spaceRepetitionPractices.id, practiceIds)))
        .forEach((p) => {
          if (!p.lastConfirmedAt) return;
          const local = new Date(new Date(p.lastConfirmedAt).getTime() - tzOffsetMinutes * 60_000);
          if (local.toISOString().slice(0, 10) === row.date) doneKeys.add(`practice:${p.id}`);
        });
    }
    // Las filas de rewiring son repeticiones ya registradas: siempre cuentan como hechas.
    siblings.filter((s) => s.taskType === "rewiring").forEach((s) => doneKeys.add(`rewiring:${s.taskId}`));

    const firstPending = siblings.findIndex((s) => !doneKeys.has(`${s.taskType}:${s.taskId}`));
    const at = firstPending === -1 ? siblings.length : firstPending;
    const order = siblings.map((s) => ({ taskType: s.taskType, taskId: s.taskId }));
    order.splice(at, 0, { taskType: row.taskType, taskId: row.taskId });
    await this.reorderTodayTaskSlotBucket(row.userId, row.date, row.slot, order);
    return this.getTodayTaskSlots(row.userId, row.date);
  }

  // Today Priorities (hasta 3 tareas "no negociables" del día, la estrellita de "Tareas de hoy")
  async getTodayPriorities(userId: string, date: string): Promise<string[]> {
    const rows = await db.select().from(todayPriorities).where(eq(todayPriorities.id, `${userId}:${date}`)).limit(1);
    return rows[0]?.taskKeys ?? [];
  }

  async setTodayPriorities(userId: string, date: string, taskKeys: string[]): Promise<string[]> {
    const id = `${userId}:${date}`;
    const result = await db.insert(todayPriorities)
      .values({ id, userId, date, taskKeys })
      .onConflictDoUpdate({ target: todayPriorities.id, set: { taskKeys, updatedAt: new Date() } })
      .returning();
    return result[0]?.taskKeys ?? taskKeys;
  }

  // "¿En qué estoy trabajando para mejorar hoy?" — una respuesta por día.
  // También trae "¿En qué voy a equivocarme hoy?" (mistakeText), de la misma fila.
  async getImprovementFocusRange(userId: string, startDate: string, endDate: string): Promise<{ date: string; text: string; mistakeText: string }[]> {
    const rows = await db.select().from(todayImprovementFocus).where(and(
      eq(todayImprovementFocus.userId, userId),
      gte(todayImprovementFocus.date, startDate),
      lte(todayImprovementFocus.date, endDate),
    ));
    return rows
      .filter((r) => r.text.trim() || (r.mistakeText ?? "").trim())
      .map((r) => ({ date: r.date, text: r.text, mistakeText: r.mistakeText ?? "" }));
  }

  // La respuesta más reciente antes de `date` (para precargar la de hoy al responder).
  async getPreviousImprovementFocus(userId: string, date: string): Promise<string | null> {
    const rows = await db.select().from(todayImprovementFocus)
      .where(and(eq(todayImprovementFocus.userId, userId), lt(todayImprovementFocus.date, date)))
      .orderBy(desc(todayImprovementFocus.date))
      .limit(5);
    return rows.find((r) => r.text.trim())?.text ?? null;
  }

  // Guarda solo las respuestas que vienen (cada pregunta se responde por separado).
  async setImprovementFocus(
    userId: string,
    date: string,
    values: { text?: string; mistakeText?: string },
  ): Promise<{ text: string; mistakeText: string }> {
    const id = `${userId}:${date}`;
    const set: { text?: string; mistakeText?: string; updatedAt: Date } = { updatedAt: new Date() };
    if (values.text !== undefined) set.text = values.text;
    if (values.mistakeText !== undefined) set.mistakeText = values.mistakeText;
    const result = await db.insert(todayImprovementFocus)
      .values({ id, userId, date, text: values.text ?? "", mistakeText: values.mistakeText ?? "" })
      .onConflictDoUpdate({ target: todayImprovementFocus.id, set })
      .returning();
    return { text: result[0]?.text ?? "", mistakeText: result[0]?.mistakeText ?? "" };
  }

  // Task Timers (contador de arranque de las tareas de "Tareas de hoy"). Trae los del día y los
  // que siguen corriendo de días anteriores (una tarea en flow que pasó la medianoche).
  async getTaskTimers(userId: string, date: string): Promise<TaskTimerRow[]> {
    return db.select().from(taskTimers).where(
      and(
        eq(taskTimers.userId, userId),
        or(eq(taskTimers.date, date), and(eq(taskTimers.status, "running"), lte(taskTimers.date, date)))
      )
    );
  }

  async upsertTaskTimer(
    userId: string,
    timer: { date: string; taskKey: string; status: "running" | "paused"; since: number | null; elapsedMs: number; starterMs: number }
  ): Promise<TaskTimerRow> {
    const id = `${userId}:${timer.date}:${timer.taskKey}`;
    const values = { ...timer, updatedAt: new Date() };
    const result = await db.insert(taskTimers)
      .values({ id, userId, ...values })
      .onConflictDoUpdate({ target: taskTimers.id, set: values })
      .returning();
    return result[0];
  }

  async deleteTaskTimer(userId: string, date: string, taskKey: string): Promise<void> {
    await db.delete(taskTimers).where(eq(taskTimers.id, `${userId}:${date}:${taskKey}`));
  }

  // Manual Today Tasks (tareas agregadas a mano en "Tareas de hoy")
  // Con endDate se trae el rango [date, endDate] (usado para previsualizar el mes en el
  // calendario, días futuros incluidos); sin él, solo las de ese día puntual.
  // Sub-pasos de las tareas de "Tareas de hoy" (ver todayTaskSubsteps en el schema).
  async getTodayTaskSubsteps(userId: string, date: string): Promise<TodayTaskSubstep[]> {
    return await db.select().from(todayTaskSubsteps)
      .where(and(eq(todayTaskSubsteps.userId, userId), eq(todayTaskSubsteps.date, date), eq(todayTaskSubsteps.removed, 0)))
      .orderBy(asc(todayTaskSubsteps.sortOrder), asc(todayTaskSubsteps.createdAt));
  }

  async getTodayTaskSubstep(id: string): Promise<TodayTaskSubstep | undefined> {
    const rows = await db.select().from(todayTaskSubsteps).where(eq(todayTaskSubsteps.id, id)).limit(1);
    return rows[0];
  }

  // Entra al final del checklist de su tarea.
  async createTodayTaskSubstep(row: { userId: string; date: string; taskType: TodayTaskSubstep["taskType"]; taskId: string; title: string }): Promise<TodayTaskSubstep> {
    const siblings = await db.select().from(todayTaskSubsteps).where(and(
      eq(todayTaskSubsteps.userId, row.userId),
      eq(todayTaskSubsteps.date, row.date),
      eq(todayTaskSubsteps.taskType, row.taskType),
      eq(todayTaskSubsteps.taskId, row.taskId)
    ));
    const sortOrder = siblings.reduce((max, s) => Math.max(max, s.sortOrder + 1), 0);
    const result = await db.insert(todayTaskSubsteps).values({ id: randomUUID(), ...row, done: 0, sortOrder }).returning();
    return result[0];
  }

  // Si la copia del día salió de un sub-paso permanente de un hábito, el nombre, el tiempo y el
  // orden también se guardan en la plantilla (el "hecho" es solo de ese día).
  async updateTodayTaskSubstep(id: string, updates: { title?: string; done?: 0 | 1; sortOrder?: number; minutes?: number | null; minutesManual?: 0 | 1; deadline?: string | null; startTime?: string | null; slot?: string | null }): Promise<TodayTaskSubstep | undefined> {
    const result = await db.update(todayTaskSubsteps).set(updates).where(eq(todayTaskSubsteps.id, id)).returning();
    const row = result[0];
    if (row?.templateId) {
      const templateUpdates: { title?: string; sortOrder?: number; minutes?: number | null; minutesManual?: 0 | 1 } = {};
      if (updates.title !== undefined) templateUpdates.title = updates.title;
      if (updates.sortOrder !== undefined) templateUpdates.sortOrder = updates.sortOrder;
      if (updates.minutes !== undefined) templateUpdates.minutes = updates.minutes;
      if (updates.minutesManual !== undefined) templateUpdates.minutesManual = updates.minutesManual;
      if (Object.keys(templateUpdates).length > 0) {
        await db.update(habitSubsteps).set(templateUpdates).where(eq(habitSubsteps.id, row.templateId));
      }
    }
    return row;
  }

  // Borrar la copia de un sub-paso permanente también borra la plantilla: deja de aparecer los
  // días siguientes (las copias de días pasados quedan como registro). Con `onlyThisDay`, la
  // copia queda marcada como borrada ese día y la plantilla sigue apareciendo los demás días.
  async deleteTodayTaskSubstep(id: string, onlyThisDay = false): Promise<void> {
    if (onlyThisDay) {
      const marked = await db.update(todayTaskSubsteps).set({ removed: 1 })
        .where(and(eq(todayTaskSubsteps.id, id), isNotNull(todayTaskSubsteps.templateId))).returning();
      if (marked.length > 0) return;
    }
    const rows = await db.delete(todayTaskSubsteps).where(eq(todayTaskSubsteps.id, id)).returning();
    const templateId = rows[0]?.templateId;
    if (templateId) await db.delete(habitSubsteps).where(eq(habitSubsteps.id, templateId));
  }

  async createHabitSubstep(row: { userId: string; habitId: string; title: string; minutes?: number | null }): Promise<HabitSubstep> {
    const siblings = await db.select().from(habitSubsteps).where(and(eq(habitSubsteps.userId, row.userId), eq(habitSubsteps.habitId, row.habitId)));
    const sortOrder = siblings.reduce((max, s) => Math.max(max, s.sortOrder + 1), 0);
    const result = await db.insert(habitSubsteps).values({ id: randomUUID(), ...row, minutes: row.minutes ?? null, sortOrder }).returning();
    return result[0];
  }

  // Copia a los sub-pasos de `date` los sub-pasos permanentes de esos hábitos que todavía no
  // tengan su copia ese día (sin confirmar). Se puede llamar las veces que haga falta.
  async syncHabitSubstepsForDate(userId: string, date: string, habitIds: string[]): Promise<number> {
    if (habitIds.length === 0) return 0;
    const templates = await db.select().from(habitSubsteps).where(and(eq(habitSubsteps.userId, userId), inArray(habitSubsteps.habitId, habitIds)));
    if (templates.length === 0) return 0;
    const existing = await db.select().from(todayTaskSubsteps).where(and(eq(todayTaskSubsteps.userId, userId), eq(todayTaskSubsteps.date, date)));
    const copied = new Set(existing.map((s) => s.templateId).filter(Boolean));
    const missing = templates.filter((t) => !copied.has(t.id)).sort((a, b) => a.sortOrder - b.sortOrder);
    // Si ese día el hábito ya tiene sub-pasos, la copia nueva va después de todos (si no, el orden
    // de la plantilla la podía meter antes del sub-paso desbloqueado y quitarle el lugar).
    const nextOrderByHabit = new Map<string, number>();
    existing.forEach((s) => {
      if (s.taskType !== "habit") return;
      nextOrderByHabit.set(s.taskId, Math.max(nextOrderByHabit.get(s.taskId) ?? 0, s.sortOrder + 1));
    });
    for (const t of missing) {
      const next = nextOrderByHabit.get(t.habitId);
      const sortOrder = next === undefined ? t.sortOrder : Math.max(t.sortOrder, next);
      if (next !== undefined) nextOrderByHabit.set(t.habitId, sortOrder + 1);
      await db.insert(todayTaskSubsteps).values({
        id: randomUUID(),
        userId,
        date,
        taskType: "habit",
        taskId: t.habitId,
        title: t.title,
        done: 0,
        sortOrder,
        minutes: t.minutes,
        minutesManual: t.minutesManual,
        templateId: t.id,
      }).onConflictDoNothing();
    }
    return missing.length;
  }

  async getPendingNodeLinkedManualTasks(userId: string, upTo: string): Promise<ManualTodayTask[]> {
    const { lte, isNull, isNotNull } = await import("drizzle-orm");
    return await db.select().from(manualTodayTasks).where(
      and(
        eq(manualTodayTasks.userId, userId),
        lte(manualTodayTasks.date, upTo),
        isNotNull(manualTodayTasks.linkedParentId),
        isNull(manualTodayTasks.linkedSkillId)
      )
    );
  }

  async getManualTodayTasks(userId: string, date: string, endDate?: string): Promise<ManualTodayTask[]> {
    if (endDate) {
      const { gte, lte } = await import("drizzle-orm");
      return await db.select().from(manualTodayTasks).where(
        and(eq(manualTodayTasks.userId, userId), gte(manualTodayTasks.date, date), lte(manualTodayTasks.date, endDate))
      );
    }
    return await db.select().from(manualTodayTasks).where(
      and(eq(manualTodayTasks.userId, userId), eq(manualTodayTasks.date, date))
    );
  }

  // Tareas "de fábrica" de cada día (las comidas), creadas como tareas manuales comunes con un
  // id determinístico por usuario/día: así se crean una sola vez por día (aunque varias
  // consultas lleguen a la vez) y, si después se mueven de franja o de día, no se recrean.
  // Cada una arranca asignada a su franja; la franja solo se crea junto con la tarea, para no
  // pisar lo que el usuario haya cambiado después.
  async seedDefaultManualTodayTasks(userId: string, date: string): Promise<void> {
    const defaults: { key: string; title: string; slot: TodayTaskSlot["slot"] }[] = [
      { key: "breakfast", title: "Desayuná", slot: "morning" },
      { key: "lunch", title: "Almorzá", slot: "midday" },
      { key: "snack", title: "Merendá", slot: "afternoon" },
      { key: "dinner", title: "Cená", slot: "night" },
    ];
    for (const d of defaults) {
      const id = `${userId}:${date}:default:${d.key}`;
      const inserted = await db.insert(manualTodayTasks)
        .values({ id, userId, date, title: d.title, done: 0 })
        .onConflictDoNothing()
        .returning();
      if (inserted.length > 0) {
        await db.insert(todayTaskSlots)
          .values({ id: `${userId}:${date}:manual:${id}`, userId, date, taskType: "manual", taskId: id, slot: d.slot, sortOrder: 0 })
          .onConflictDoNothing();
      }
    }
  }

  async getManualTodayTask(id: string): Promise<ManualTodayTask | undefined> {
    const result = await db.select().from(manualTodayTasks).where(eq(manualTodayTasks.id, id));
    return result[0];
  }

  async createManualTodayTask(task: InsertManualTodayTask): Promise<ManualTodayTask> {
    const id = randomUUID();
    const result = await db.insert(manualTodayTasks).values({ id, ...task }).returning();
    return result[0];
  }

  async updateManualTodayTask(id: string, updates: Partial<Pick<InsertManualTodayTask, "title" | "done" | "date" | "minutes" | "linkedSkillId" | "deadline" | "startTime" | "xpAwarded">>): Promise<ManualTodayTask | undefined> {
    const updateData: Record<string, unknown> = {};
    if (updates.xpAwarded !== undefined) updateData.xpAwarded = updates.xpAwarded;
    if (updates.minutes !== undefined) updateData.minutes = updates.minutes;
    if (updates.deadline !== undefined) updateData.deadline = updates.deadline;
    if (updates.startTime !== undefined) updateData.startTime = updates.startTime;
    if (updates.title !== undefined) updateData.title = updates.title;
    if (updates.done !== undefined) updateData.done = updates.done;
    if (updates.date !== undefined) updateData.date = updates.date;
    const result = await db.update(manualTodayTasks).set(updateData).where(eq(manualTodayTasks.id, id)).returning();
    return result[0];
  }

  async deleteManualTodayTask(id: string): Promise<void> {
    await db.delete(manualTodayTasks).where(eq(manualTodayTasks.id, id));
  }

  // Actividades (tareas ya armadas con XP) del acordeón "Actividades" de "Tareas de hoy".
  async getTodayActivities(userId: string): Promise<TodayActivity[]> {
    return await db.select().from(todayActivities).where(eq(todayActivities.userId, userId))
      .orderBy(asc(todayActivities.sortOrder), asc(todayActivities.createdAt));
  }

  async getTodayActivity(id: string): Promise<TodayActivity | undefined> {
    const rows = await db.select().from(todayActivities).where(eq(todayActivities.id, id)).limit(1);
    return rows[0];
  }

  async createTodayActivity(row: { userId: string; title: string; xp: number; skillIds: string[] }): Promise<TodayActivity> {
    const siblings = await db.select().from(todayActivities).where(eq(todayActivities.userId, row.userId));
    const sortOrder = siblings.reduce((max, s) => Math.max(max, s.sortOrder + 1), 0);
    const result = await db.insert(todayActivities).values({ id: randomUUID(), ...row, sortOrder }).returning();
    return result[0];
  }

  async updateTodayActivity(id: string, updates: { title?: string; xp?: number; skillIds?: string[] }): Promise<TodayActivity | undefined> {
    const result = await db.update(todayActivities).set(updates).where(eq(todayActivities.id, id)).returning();
    return result[0];
  }

  async deleteTodayActivity(id: string): Promise<void> {
    await db.delete(todayActivities).where(eq(todayActivities.id, id));
  }
}

export const storage = new DbStorage();

