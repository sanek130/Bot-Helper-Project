import { test } from 'node:test';
import assert from 'node:assert/strict';
import { getWorkClassKey, ownClassKeyOf, getStaffClassKey, describeClassKey, isStaff, isWorkingClass } from '../src/bot/guards.js';

// Регрессия: карточка ДЗ читала user.school/class, а добавление писало в getWorkClassKey(user).
// У staff с чужим рабочим классом значения расходились, и ДЗ уходило не в тот класс.
// Ниже зафиксировано, что класс для чтения и для записи — одно и то же значение.

const student = { school: 'школа 25', class: '10А', role: 'user' };
const classAdmin = { school: 'школа 25', class: '10А', role: 'admin' };
const moderatorOwn = { school: 'школа 25', class: '10А', role: 'moderator' };
const moderatorForeign = { school: 'школа 25', class: '10А', role: 'moderator', workClassKey: 'школа 72::9Б' };
const creatorForeign = { school: 'школа 25', class: '10А', role: 'creator', workClassKey: 'школа 72::9Б' };

test('участник и админ класса работают со своим классом', () => {
  for (const user of [student, classAdmin]) {
    assert.equal(getWorkClassKey(user), 'школа 25::10А');
    assert.equal(getWorkClassKey(user), ownClassKeyOf(user));
  }
});

test('модератор без рабочего класса работает со своим', () => {
  assert.equal(getWorkClassKey(moderatorOwn), 'школа 25::10А');
  assert.equal(isWorkingClass(moderatorOwn, 'школа 25::10А'), false);
});

test('staff с рабочим классом работает с ним', () => {
  for (const user of [moderatorForeign, creatorForeign]) {
    assert.equal(getWorkClassKey(user), 'школа 72::9Б');
    assert.equal(ownClassKeyOf(user), 'школа 25::10А');
  }
});

test('у staff рабочий класс помечается отличающимся от собственного', () => {
  assert.equal(isWorkingClass(moderatorForeign, 'школа 72::9Б'), true);
  assert.equal(isWorkingClass(moderatorForeign, 'школа 25::10А'), false);
  // У обычного участника рабочего класса не бывает, даже если поле осталось в документе.
  assert.equal(isWorkingClass({ ...student, workClassKey: 'школа 72::9Б' }, 'школа 72::9Б'), false);
});

test('роль admin не получает рабочий класс: право на чужой класс есть только у staff', () => {
  const weird = { ...classAdmin, workClassKey: 'школа 72::9Б' };
  assert.equal(isStaff(weird), false);
  assert.equal(getWorkClassKey(weird), 'школа 25::10А');
});

test('getStaffClassKey падает обратно на собственный класс', () => {
  assert.equal(getStaffClassKey({ ...moderatorOwn }), 'школа 25::10А');
  assert.equal(getStaffClassKey({ ...moderatorForeign }), 'школа 72::9Б');
  assert.equal(getStaffClassKey({ ...moderatorOwn, workClassKey: '' }), 'школа 25::10А');
});

test('шапка карточки берёт школу и класс из того же ключа, что и операции', () => {
  for (const user of [student, classAdmin, moderatorOwn, moderatorForeign, creatorForeign]) {
    const classKey = getWorkClassKey(user);
    const { school, className } = describeClassKey(classKey);
    // Ключ, собранный из подписи, обязан совпасть с ключом операций.
    assert.equal(`${school}::${className}`, classKey, `расхождение для ${user.role}`);
  }
});

test('describeClassKey разбирает класс с двойным двоеточием в названии школы', () => {
  const { school, className } = describeClassKey('школа::филиал::9Б');
  // Разделитель один, поэтому школа получает первую часть — так же, как parseClassKey.
  assert.equal(school, 'школа');
  assert.equal(className, 'филиал::9Б');
});

test('без класса возвращается пустая строка, а не «undefined::undefined»', () => {
  assert.equal(getWorkClassKey({ role: 'user' }), '');
  assert.equal(getWorkClassKey(null), '');
  assert.equal(ownClassKeyOf({ school: 'школа 25' }), '');
  assert.deepEqual(describeClassKey(''), { school: '', className: '' });
});