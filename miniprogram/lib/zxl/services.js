// 校园服务：查人 / 图书馆 / 自习室 / 健身 / 签到
// 照抄 FB8EC923 / 143A8DB5 / 22DF6D12 / 3C3AA2A5 / A2606484 的解码与状态

var CE = require('./contract.js');
var time = require('./time.js');
var remote = require('./remote.js');

function cut(v, max) {
  return typeof v === 'string' ? (v.length > max ? v.slice(0, max) : v) : '';
}

function strArr(v, maxItems, maxLen) {
  return Array.isArray(v)
    ? v
        .filter(function (x) {
          return typeof x === 'string' && x;
        })
        .slice(0, maxItems)
        .map(function (x) {
          return cut(x, maxLen);
        })
    : [];
}

// ---------------- 通讯录 ----------------
function decodePerson(raw) {
  if (!CE.isRecord(raw)) return null;
  var name = raw.name;
  if (!CE.isNonEmptyString(String(name || ''))) return null;
  var supervisor = CE.isRecord(raw.supervisor) && CE.isNonEmptyString(String(raw.supervisor.name || ''))
    ? { key: cut(String(raw.supervisor.key || ''), 16), name: cut(raw.supervisor.name, 40), dept: cut(String(raw.supervisor.dept || ''), 40) }
    : null;
  return {
    key: cut(String(raw.key || ''), 16),
    name: cut(String(name), 40),
    kinds: strArr(raw.kinds, 4, 10),
    depts: strArr(raw.depts, 6, 40),
    title: cut(String(raw.title || ''), 80),
    tenure: cut(String(raw.tenure || ''), 40),
    roles: Array.isArray(raw.roles)
      ? raw.roles
          .filter(CE.isRecord)
          .slice(0, 8)
          .map(function (r) {
            return {
              kind: cut(String(r.kind || ''), 20),
              title: cut(String(r.title || ''), 80),
              dept: cut(String(r.dept || ''), 40),
              duties: cut(String(r.duties || ''), 400),
              manages: strArr(r.manages, 40, 40),
              assists: strArr(r.assists, 40, 40)
            };
          })
      : [],
    posts: Array.isArray(raw.posts)
      ? raw.posts
          .filter(CE.isRecord)
          .slice(0, 12)
          .map(function (p) {
            return { post: cut(String(p.post || ''), 80), dept: cut(String(p.dept || ''), 40), desc: cut(String(p.desc || ''), 300) };
          })
      : [],
    student: raw.student === true,
    major: cut(String(raw.major || ''), 40),
    tutorDept: CE.isRecord(raw.tutor) ? cut(String(raw.tutor.dept || ''), 40) : '',
    grads: CE.isFiniteNumber(Number(raw.grads)) ? Math.max(0, Math.floor(Number(raw.grads))) : 0,
    supervisor: supervisor
  };
}

function decodeSuggest(data) {
  var d = CE.isRecord(data) ? data : {};
  var items = Array.isArray(d.items) ? d.items : [];
  return {
    items: items
      .filter(CE.isRecord)
      .filter(function (x) {
        return CE.isNonEmptyString(String(x.key || '')) && CE.isNonEmptyString(String(x.name || ''));
      })
      .slice(0, 20)
      .map(function (x) {
        return {
          key: cut(String(x.key), 16),
          name: cut(String(x.name), 40),
          kinds: strArr(x.kinds, 4, 10),
          dept: cut(String(x.dept || ''), 40),
          title: cut(String(x.title || ''), 80)
        };
      }),
    left: CE.isFiniteNumber(Number(d.left)) ? Number(d.left) : null,
    limit: CE.isFiniteNumber(Number(d.limit)) ? Number(d.limit) : 5
  };
}

function suggest(q) {
  return remote.call('/directory/suggest', 'GET', { q: q }).then(decodeSuggest);
}

function person(key) {
  return remote.call('/directory/person', 'GET', { key: key }).then(function (data) {
    var d = CE.isRecord(data) ? data : {};
    if (d.locked === true) return { person: null, locked: true, left: 0 };
    return { person: decodePerson(d.person || d), locked: false, left: CE.isFiniteNumber(Number(d.left)) ? Number(d.left) : null };
  });
}

function directoryMeta() {
  return remote.call('/directory/meta', 'GET').then(decodeMeta);
}

// 目录元数据（院系/职称等筛选项）
function decodeMeta(data) {
  var d = CE.isRecord(data) ? data : {};
  var arr = function (list) {
    return Array.isArray(list)
      ? list.filter(function (v) {
          return typeof v === "string" && v.trim();
        }).slice(0, 200)
      : [];
  };
  return { depts: arr(d.depts), titles: arr(d.titles), kinds: arr(d.kinds) };
}

// 取消报名（照抄 3C3AA2A5.cancelRegistration：POST /second/cancel）
function cancelRegistration(activityId, title) {
  return remote
    .call('/second/cancel', 'POST', { activityId: String(activityId), title: String(title || '') }, 60000)
    .then(function (data) {
      var d = CE.isRecord(data) ? data : {};
      return {
        result: typeof d.result === 'string' ? d.result.slice(0, 20) : '',
        message: typeof d.message === 'string' ? d.message.slice(0, 120) : ''
      };
    });
}

// ---------------- 图书馆 ----------------
// 照抄 decodeOverview：字段一律归约（数字/字符串/上限），顶层非法返回 null
function decodeLibrary(data) {
  if (!CE.isRecord(data)) return null;
  var num = function (v) {
    return CE.isFiniteNumber(Number(v)) ? Number(v) : 0;
  };
  var str = function (v, n) {
    return typeof v === 'string' ? v.trim().slice(0, n) : '';
  };
  var rules = CE.isRecord(data.rules) ? data.rules : {};
  var mapSlots = function (list) {
    return Array.isArray(list)
      ? list.slice(0, 8).map(function (s) {
          var st = String(s && s.state);
          return {
            key: str(s && s.key, 11),
            start: str(s && s.start, 5),
            end: str(s && s.end, 5),
            state: ['free', 'taken', 'mine', 'queue', 'past'].indexOf(st) >= 0 ? st : 'taken'
          };
        })
      : [];
  };
  return {
    rules: {
      advanceDays: num(rules.advanceDays) || 2,
      advanceTime: str(rules.advanceTime, 5) || '00:00',
      numLimit: num(rules.numLimit) || 2,
      signDuration: num(rules.signDuration) || 30,
      preSignDuration: num(rules.preSignDuration) || 30
    },
    date: str(data.date, 10),
    open: data.open === true,
    openAt: num(data.openAt),
    days: Array.isArray(data.days) ? data.days.slice(0, 40) : [],
    rooms: Array.isArray(data.rooms)
      ? data.rooms.slice(0, 40).map(function (r) {
          return {
            id: num(r && r.id),
            name: str(r && r.name, 20),
            kind: (r && r.kind) === 'group' ? 'group' : 'single',
            slots: mapSlots(r && r.slots)
          };
        })
      : [],
    mine: Array.isArray(data.mine)
      ? data.mine.slice(0, 10).map(function (m) {
          return {
            id: m && m.id !== undefined ? m.id : 0,
            roomId: num(m && m.roomId),
            room: str(m && m.room, 20),
            start: num(m && m.start),
            end: num(m && m.end),
            remark: str(m && m.remark, 40),
            status: num(m && m.status)
          };
        })
      : [],
    queue: Array.isArray(data.queue)
      ? data.queue.slice(0, 30).map(function (q) {
          return {
            id: num(q && q.id),
            kind: str(q && q.kind, 8),
            date: str(q && q.date, 10),
            slot: str(q && q.slot, 11),
            openAt: num(q && q.openAt),
            status: str(q && q.status, 12),
            message: str(q && q.message, 60),
            roomName: str(q && q.roomName, 20),
            rooms: Array.isArray(q && q.rooms) ? q.rooms.slice(0, 3) : []
          };
        })
      : [],
    phone: str(data.phone, 13)
  };
}

function libraryOverview(date) {
  return remote.call('/library', 'GET', date ? { date: date } : {}).then(decodeLibrary);
}

function libraryBook(payload) {
  var body = Object.assign({}, payload);
  if (Array.isArray(body.rooms)) body.rooms = body.rooms.slice(0, 3);
  return remote.call('/library/book', 'POST', body, 150000);
}

function librarySavePhone(phone) {
  return remote.call('/library/phone', 'POST', { phone: phone }, 20000);
}

function decodeRooms(data) {
  var d = CE.isRecord(data) ? data : {};
  var periods = Array.isArray(d.periods)
    ? d.periods
        .filter(function (p) {
          return CE.isRecord(p) && Number(p.n) > 0;
        })
        .map(function (p) {
          return { n: Number(p.n), time: cut(String(p.time || ''), 20) };
        })
    : [];
  return {
    campus: cut(String(d.campus || ''), 8),
    campusName: cut(String(d.campusName || ''), 10),
    date: cut(String(d.date || ''), 10),
    week: Number(d.week) || 0,
    weekday: Number(d.weekday) || 0,
    periods: periods,
    rooms: Array.isArray(d.rooms)
      ? d.rooms.map(function (r) {
          return {
            id: cut(String(r.id || ''), 40),
            name: cut(String(r.name || ''), 40),
            building: cut(String(r.building || '其他'), 20),
            seats: Number(r.seats) || 0,
            kind: cut(String(r.kind || ''), 20),
            free: Array.isArray(r.free) ? r.free.filter(function (n) { return CE.isFiniteNumber(n); }) : []
          };
        })
      : [],
    quota: CE.isRecord(d.quota)
      ? {
          member: d.quota.member === true,
          freeQueries: Number(d.quota.freeQueries) || 0,
          usedQueries: Number(d.quota.usedQueries) || 0,
          leftQueries: CE.isFiniteNumber(Number(d.quota.leftQueries)) ? Number(d.quota.leftQueries) : null
        }
      : null
  };
}

function roomsDay(campus, day) {
  return remote.call('/rooms', 'GET', { campus: campus, day: String(day || 0) }).then(decodeRooms);
}

function roomWatch(payload) {
  return remote.call('/rooms/watch', 'POST', payload);
}
// ---------------- 健身 ----------------
function fitnessSites() {
  return remote.call('/fitness/sites', 'GET', null, 90000).then(function (data) {
    var d = CE.isRecord(data) ? data : {};
    return {
      plan: CE.isRecord(d.plan) ? { name: cut(String(d.plan.name || ''), 60), desc: cut(String(d.plan.desc || ''), 300) } : null,
      sites: Array.isArray(d.sites)
        ? d.sites.map(function (s) {
            return { id: cut(String(s.id || ''), 20), name: cut(String(s.name || ''), 40) };
          })
        : []
    };
  });
}

function fitnessSlots(siteId, date) {
  var body = { siteId: siteId };
  if (date) body.date = date;
  return remote.call('/fitness/slots', 'GET', body, 90000).then(function (data) {
    var d = CE.isRecord(data) ? data : {};
    return {
      dates: Array.isArray(d.dates) ? d.dates.slice(0, 30).map(function (x) { return cut(String(x), 10); }) : [],
      date: cut(String(d.date || ''), 10),
      slots: Array.isArray(d.slots)
        ? d.slots.map(function (s) {
            return {
              classId: cut(String(s.classId || ''), 20),
              testTime: cut(String(s.testTime || ''), 30),
              test: cut(String(s.test || ''), 40),
              name: cut(String(s.name || ''), 40),
              booked: Number(s.booked) || 0,
              max: Number(s.max) || 0
            };
          })
        : []
    };
  });
}

function fitnessBook(payload) {
  return remote.call('/fitness/book', 'POST', payload, 90000);
}
var CHECKIN_STATE_TEXT = {
  open: '签到入口已开放',
  'not-open': '主办方尚未开启定位签到',
  'not-started': '未到签到时间',
  ended: '签到时间已结束',
  signed: '已签到',
  unknown: '暂时无法确认签到状态'
};

// ---------------- 签到 ----------------

function decodePending(data) {
  var d = CE.isRecord(data) ? data : {};
  var items = Array.isArray(d.items)
    ? d.items
        .filter(function (it) {
          return CE.isRecord(it) && /^[0-9]{1,12}$/.test(String(it.activityId || ''));
        })
        .map(function (it) {
          var st = String(it.state || '');
          if (!CHECKIN_STATE_TEXT[st]) st = 'unknown';
          return {
            activityId: String(it.activityId),
            title: cut(String(it.title || '活动 ' + it.activityId), 80),
            state: st,
            stateText: CHECKIN_STATE_TEXT[st],
            checkinText: cut(String(it.checkinText || ''), 80),
            lines: strArr(it.lines, 4, 80),
            actionable: st === 'open'
          };
        })
    : [];
  var coordType = String(d.coordType || '');
  if (['gcj02', 'bd09', 'wgs84'].indexOf(coordType) < 0) coordType = 'gcj02';
  return { items: items, coordType: coordType, coordVerified: d.coordVerified === true, protocolOk: d.protocolOk === true };
}

function checkinPending(watch) {
  return remote.call('/checkin/pending', 'GET', watch ? { watch: '1' } : {}, 45000).then(decodePending);
}

function locate(type) {
  return new Promise(function (resolve, reject) {
    if (typeof wx === 'undefined' || !wx.startLocationUpdate || !wx.onLocationChange) {
      reject({ code: 'unavailable', message: '当前环境无法定位' });
      return;
    }
    var settled = false;
    var timer = null;
    function cleanup() {
      if (timer) {
        clearTimeout(timer);
        timer = null;
      }
      if (typeof wx.offLocationChange === 'function') {
        try { wx.offLocationChange(onChange); } catch (e) {}
      }
      if (typeof wx.stopLocationUpdate === 'function') {
        try { wx.stopLocationUpdate({}); } catch (e) {}
      }
    }
    function onChange(res) {
      if (settled) return;
      settled = true;
      cleanup();
      resolve({ longitude: res.longitude, latitude: res.latitude, accuracy: res.accuracy });
    }
    timer = setTimeout(function () {
      if (settled) return;
      settled = true;
      cleanup();
      reject({ code: 'unavailable', message: '获取位置超时，请打开手机定位后重试' });
    }, 8000);
    wx.onLocationChange(onChange);
    wx.startLocationUpdate({
      type: type || 'wgs84',
      fail: function (err) {
        if (settled) return;
        settled = true;
        cleanup();
        var msg = String((err && err.errMsg) || '');
        if (/auth deny|auth denied|authorize/i.test(msg)) reject({ code: 'denied', message: '未授权位置信息，无法定位签到' });
        else reject({ code: 'unavailable', message: '暂时无法获取位置，请打开手机定位后重试' });
      }
    });
  });
}

// 先 wgs84，被拒直接抛；其它失败降级 gcj02
function submitCheckin(activityId, title, coordType, auto) {
  return locate('wgs84')
    .catch(function (err) {
      if (err && err.code === 'denied') throw err;
      return locate('gcj02').then(function (pos) {
        return Object.assign({}, pos, { coordType: 'gcj02' });
      });
    })
    .then(function (pos) {
      return remote.call(
        '/checkin/submit',
        'POST',
        {
          activityId: activityId,
          title: title,
          longitude: pos.longitude,
          latitude: pos.latitude,
          coordType: pos.coordType || coordType || 'wgs84',
          auto: auto === true
        },
        60000
      );
    })
    .then(function (data) {
      var d = CE.isRecord(data) ? data : {};
      var result = String(d.result || '');
      if (['confirmed', 'already', 'rejected'].indexOf(result) < 0) result = 'uncertain';
      return {
        result: result,
        message: cut(String(d.message || ''), 60),
        tooFar: d.tooFar === true,
        distanceM: CE.isFiniteNumber(Number(d.distanceM)) ? Math.max(0, Math.round(Number(d.distanceM))) : null
      };
    });
}

module.exports = {
  cancelRegistration: cancelRegistration,
  CHECKIN_STATE_TEXT: CHECKIN_STATE_TEXT,
  decodeMeta: decodeMeta,
  decodePerson: decodePerson,
  decodeSuggest: decodeSuggest,
  suggest: suggest,
  person: person,
  directoryMeta: directoryMeta,
  decodeLibrary: decodeLibrary,
  libraryOverview: libraryOverview,
  libraryBook: libraryBook,
  librarySavePhone: librarySavePhone,
  decodeRooms: decodeRooms,
  roomsDay: roomsDay,
  roomWatch: roomWatch,
  fitnessSites: fitnessSites,
  fitnessSlots: fitnessSlots,
  fitnessBook: fitnessBook,
  decodePending: decodePending,
  checkinPending: checkinPending,
  locate: locate,
  submitCheckin: submitCheckin
};
