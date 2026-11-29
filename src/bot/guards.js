import { TEXTS } from './texts.js';
import { getUserByTgId } from '../services/userService.js';
import { getClassKey, parseClassKey } from '../services/homeworkService.js';
import { isModerator, isCreator, canManageClass as canManage, canEditHomework as canEdit, isClassMember } from './roles.js';
import { getMenuOnlyKeyboard, getUnregisteredKeyboard } from './keyboards.js';
import { show, toast } from './ui.js';

async function deny(ctx, text, keyboard = getMenuOnlyKeyboard()) {
  if (ctx.callbackQuery) await toast(ctx, text, true);
  await show(ctx, text, keyboard);
  return null;
}

// Пользователь перечитывается из БД: роль могла измениться после загрузки middleware.
export async function loadUser(ctx) {
  if (!ctx.from) return null;
  const user = await getUserByTgId(ctx.from.id);
  ctx.state.user = user;
  ctx.user = user;
  return user;
}

export async function requireActive(ctx) {
  const user = await loadUser(ctx);
  if (!user || user.status !== 'active') return deny(ctx, TEXTS.UNREGISTERED_ACCESS, getUnregisteredKeyboard(user));
  return user;
}

export async function requireAdmin(ctx, text = TEXTS.NO_RIGHTS) {
  const user = await requireActive(ctx);
  if (!user) return null;
  if (user.adminBanned && !isModerator(user)) return deny(ctx, TEXTS.ADMIN_BANNED_NO_RIGHTS);
  // Управление классом доступно любому его участнику, не только роли admin.
  if (!canManage(user)) return deny(ctx, text);
  return user;
}

// Право менять ДЗ и расписание: участник класса с ролью admin (или staff).
// Отдельно от requireAdmin: тот отвечает за состав, этот — за содержимое.
export async function requireHomeworkEditor(ctx, text = TEXTS.ADD_NO_RIGHTS) {
  const user = await requireActive(ctx);
  if (!user) return null;
  if (user.adminBanned && !isModerator(user)) return deny(ctx, TEXTS.ADMIN_BANNED_NO_RIGHTS);
  if (!canEdit(user)) return deny(ctx, text);
  return user;
}

export async function requireModerator(ctx) {
  const user = await requireActive(ctx);
  if (!user) return null;
  if (!isModerator(user)) return deny(ctx, TEXTS.MODERATOR_ONLY);
  return user;
}

export async function requireCreator(ctx) {
  const user = await requireActive(ctx);
  if (!user) return null;
  if (!isCreator(user)) return deny(ctx, TEXTS.CREATOR_ONLY);
  return user;
}

// Права на действия с классом: у staff — всегда, у участника — на свой класс.
// Используется флоу управления составом, где нужно отличить «свой» класс от чужого.
export function canManageTargetClass(actor, classKey) {
  if (!actor) return false;
  if (isModerator(actor)) return true;
  if (!isClassMember(actor)) return false;
  return getWorkClassKey(actor) === String(classKey || '');
}

// Модератор не трогает модераторов и создателей; создатель не трогает других создателей.
// Себя нельзя банить, понижать, варнить и удалять — только смотреть карточку.
export function canModerate(actor, target, action = 'view') {
  if (!actor || !target) return false;
  const self = actor.specId === target.specId;
  if (self) return action === 'view';
  if (target.role === 'creator') return false;
  if (target.role === 'moderator' && actor.role !== 'creator') return false;
  return isModerator(actor);
}

// Класс, с которым человек работает прямо сейчас, — единственный источник истины.
// Раньше карточка дня читала user.school/class, а добавление ДЗ писало в getWorkClassKey(user).
// У модератора и создателя эти значения расходятся, и ДЗ уходило в один класс, а шапка
// показывала другой. Теперь чтение и запись берут одно и то же значение.
export function getWorkClassKey(user) {
  if (!user) return '';
  if (isStaff(user)) return getStaffClassKey(user);
  return ownClassKeyOf(user);
}

// Свой класс аккаунта: школа и класс самого пользователя.
export function ownClassKeyOf(user) {
  if (!user?.school || !user?.class) return '';
  return getClassKey(user.school, user.class);
}

// Рабочий класс staff: выбранный в панели, иначе собственный.
export function getStaffClassKey(user) {
  if (user?.workClassKey) return user.workClassKey;
  return ownClassKeyOf(user);
}

// Модератор и создатель работают с любым классом, остальные — только со своим.
export function isStaff(user) {
  return Boolean(user) && ['moderator', 'creator'].includes(user.role);
}

// Школа и класс в подписи: берутся из того же ключа, по которому идут операции,
// поэтому шапка не может показать один класс, а записать в другой.
export function describeClassKey(classKey) {
  // Разбираем тем же парсером, что и остальной код: иначе школа с '::' в названии
  // обрезалась бы, и подпись перестала бы складываться обратно в ключ.
  const { school, class: className } = parseClassKey(classKey);
  return { school, className };
}

// Класс выбран как рабочий и отличается от собственного: только у staff такое возможно.
// Нужен, чтобы пометить в интерфейсе, что человек смотрит чужой класс.
export function isWorkingClass(user, classKey) {
  if (!isStaff(user)) return false;
  const own = ownClassKeyOf(user);
  return Boolean(classKey) && Boolean(user.workClassKey) && classKey !== own;
}
