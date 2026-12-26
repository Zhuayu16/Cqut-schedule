(function (require, module, exports) {
// ---- swc 运行时垫片（仅这几个模块需要）----
function _classCallCheck(instance, Constructor) {
  if (!(instance instanceof Constructor)) throw new TypeError('Cannot call a class as a function');
}
function _defineProperties(target, props) {
  for (var i = 0; i < props.length; i++) {
    var d = props[i];
    d.enumerable = d.enumerable || false;
    d.configurable = true;
    if ('value' in d) d.writable = true;
    Object.defineProperty(target, d.key, d);
  }
}
function _createClass(Constructor, protoProps, staticProps) {
  if (protoProps) _defineProperties(Constructor.prototype, protoProps);
  if (staticProps) _defineProperties(Constructor, staticProps);
  return Constructor;
}
function _defineProperty(obj, key, value) {
  if (key in obj) {
    Object.defineProperty(obj, key, { value: value, enumerable: true, configurable: true, writable: true });
  } else {
    obj[key] = value;
  }
  return obj;
}
var __shim = {
  _class_call_check: _classCallCheck,
  _class_call_check_js: _classCallCheck,
  _create_class: _createClass,
  _create_class_js: _createClass,
  _define_property: _defineProperty,
  _define_property_js: _defineProperty,
};
function __req(name) {
  var key = String(name).replace('@swc/runtime/', '').replace(/\.js$/, '');
  if (__shim[key]) return { _: __shim[key] };
  throw new Error('未支持的运行时依赖: ' + name);
}

    "use strict";
    Object.defineProperty(exports, "__esModule", { value: !0 }),
      Object.defineProperty(exports, "qrcodegen", {
        enumerable: !0,
        get: function () {
          return a;
        },
      });
    var e,
      t,
      r,
      n,
      i,
      o,
      a,
      s = __req("@swc/runtime/_class_call_check.js"),
      u = __req("@swc/runtime/_create_class.js"),
      h = __req("@swc/runtime/_define_property.js");
    !(function (e) {
      var t = /*#__PURE__*/ (function () {
        function t(e, r, n, o) {
          if (
            (s._(this, t),
            h._(this, "version", void 0),
            h._(this, "errorCorrectionLevel", void 0),
            h._(this, "size", void 0),
            h._(this, "mask", void 0),
            h._(this, "modules", void 0),
            h._(this, "isFunction", void 0),
            (this.version = e),
            (this.errorCorrectionLevel = r),
            (this.modules = []),
            (this.isFunction = []),
            e < t.MIN_VERSION || e > t.MAX_VERSION)
          )
            throw RangeError("Version value out of range");
          if (o < -1 || o > 7) throw RangeError("Mask value out of range");
          this.size = 4 * e + 17;
          for (var a = [], u = 0; u < this.size; u++) a.push(!1);
          for (var l = 0; l < this.size; l++)
            this.modules.push(a.slice()), this.isFunction.push(a.slice());
          this.drawFunctionPatterns();
          var f = this.addEccAndInterleave(n);
          if ((this.drawCodewords(f), -1 == o))
            for (var d = 1e9, v = 0; v < 8; v++) {
              this.applyMask(v), this.drawFormatBits(v);
              var c = this.getPenaltyScore();
              c < d && ((o = v), (d = c)), this.applyMask(v);
            }
          i(0 <= o && o <= 7),
            (this.mask = o),
            this.applyMask(o),
            this.drawFormatBits(o),
            (this.isFunction = []);
        }
        return (
          u._(
            t,
            [
              {
                key: "getModule",
                value: function (e, t) {
                  return (
                    0 <= e &&
                    e < this.size &&
                    0 <= t &&
                    t < this.size &&
                    this.modules[t][e]
                  );
                },
              },
              {
                key: "drawFunctionPatterns",
                value: function () {
                  for (var e = 0; e < this.size; e++)
                    this.setFunctionModule(6, e, e % 2 == 0),
                      this.setFunctionModule(e, 6, e % 2 == 0);
                  this.drawFinderPattern(3, 3),
                    this.drawFinderPattern(this.size - 4, 3),
                    this.drawFinderPattern(3, this.size - 4);
                  for (
                    var t = this.getAlignmentPatternPositions(),
                      r = t.length,
                      n = 0;
                    n < r;
                    n++
                  )
                    for (var i = 0; i < r; i++)
                      (0 != n || 0 != i) &&
                        (0 != n || i != r - 1) &&
                        (n != r - 1 || 0 != i) &&
                        this.drawAlignmentPattern(t[n], t[i]);
                  this.drawFormatBits(0), this.drawVersion();
                },
              },
              {
                key: "drawFormatBits",
                value: function (e) {
                  for (
                    var t = (this.errorCorrectionLevel.formatBits << 3) | e,
                      r = t,
                      o = 0;
                    o < 10;
                    o++
                  )
                    r = (r << 1) ^ ((r >>> 9) * 1335);
                  var a = ((t << 10) | r) ^ 21522;
                  i(a >>> 15 == 0);
                  for (var s = 0; s <= 5; s++)
                    this.setFunctionModule(8, s, n(a, s));
                  this.setFunctionModule(8, 7, n(a, 6)),
                    this.setFunctionModule(8, 8, n(a, 7)),
                    this.setFunctionModule(7, 8, n(a, 8));
                  for (var u = 9; u < 15; u++)
                    this.setFunctionModule(14 - u, 8, n(a, u));
                  for (var h = 0; h < 8; h++)
                    this.setFunctionModule(this.size - 1 - h, 8, n(a, h));
                  for (var l = 8; l < 15; l++)
                    this.setFunctionModule(8, this.size - 15 + l, n(a, l));
                  this.setFunctionModule(8, this.size - 8, !0);
                },
              },
              {
                key: "drawVersion",
                value: function () {
                  if (!(this.version < 7)) {
                    for (var e = this.version, t = 0; t < 12; t++)
                      e = (e << 1) ^ ((e >>> 11) * 7973);
                    var r = (this.version << 12) | e;
                    i(r >>> 18 == 0);
                    for (var o = 0; o < 18; o++) {
                      var a = n(r, o),
                        s = this.size - 11 + (o % 3),
                        u = Math.floor(o / 3);
                      this.setFunctionModule(s, u, a),
                        this.setFunctionModule(u, s, a);
                    }
                  }
                },
              },
              {
                key: "drawFinderPattern",
                value: function (e, t) {
                  for (var r = -4; r <= 4; r++)
                    for (var n = -4; n <= 4; n++) {
                      var i = Math.max(Math.abs(n), Math.abs(r)),
                        o = e + n,
                        a = t + r;
                      0 <= o &&
                        o < this.size &&
                        0 <= a &&
                        a < this.size &&
                        this.setFunctionModule(o, a, 2 != i && 4 != i);
                    }
                },
              },
              {
                key: "drawAlignmentPattern",
                value: function (e, t) {
                  for (var r = -2; r <= 2; r++)
                    for (var n = -2; n <= 2; n++)
                      this.setFunctionModule(
                        e + n,
                        t + r,
                        1 != Math.max(Math.abs(n), Math.abs(r)),
                      );
                },
              },
              {
                key: "setFunctionModule",
                value: function (e, t, r) {
                  (this.modules[t][e] = r), (this.isFunction[t][e] = !0);
                },
              },
              {
                key: "addEccAndInterleave",
                value: function (e) {
                  var r = function (e) {
                      f.forEach(function (t, r) {
                        (e != l - s || r >= h) && g.push(t[e]);
                      });
                    },
                    n = this.version,
                    o = this.errorCorrectionLevel;
                  if (e.length != t.getNumDataCodewords(n, o))
                    throw RangeError("Invalid argument");
                  for (
                    var a = t.NUM_ERROR_CORRECTION_BLOCKS[o.ordinal][n],
                      s = t.ECC_CODEWORDS_PER_BLOCK[o.ordinal][n],
                      u = Math.floor(t.getNumRawDataModules(n) / 8),
                      h = a - (u % a),
                      l = Math.floor(u / a),
                      f = [],
                      d = t.reedSolomonComputeDivisor(s),
                      v = 0,
                      c = 0;
                    v < a;
                    v++
                  ) {
                    var m = e.slice(c, c + l - s + (v < h ? 0 : 1));
                    c += m.length;
                    var _ = t.reedSolomonComputeRemainder(m, d);
                    v < h && m.push(0), f.push(m.concat(_));
                  }
                  for (var g = [], y = 0; y < f[0].length; y++) r(y);
                  return i(g.length == u), g;
                },
              },
              {
                key: "drawCodewords",
                value: function (e) {
                  if (
                    e.length !=
                    Math.floor(t.getNumRawDataModules(this.version) / 8)
                  )
                    throw RangeError("Invalid argument");
                  for (var r = 0, o = this.size - 1; o >= 1; o -= 2) {
                    6 == o && (o = 5);
                    for (var a = 0; a < this.size; a++)
                      for (var s = 0; s < 2; s++) {
                        var u = o - s,
                          h = ((o + 1) & 2) == 0 ? this.size - 1 - a : a;
                        !this.isFunction[h][u] &&
                          r < 8 * e.length &&
                          ((this.modules[h][u] = n(e[r >>> 3], 7 - (7 & r))),
                          r++);
                      }
                  }
                  i(r == 8 * e.length);
                },
              },
              {
                key: "applyMask",
                value: function (e) {
                  if (e < 0 || e > 7)
                    throw RangeError("Mask value out of range");
                  for (var t = 0; t < this.size; t++)
                    for (var r = 0; r < this.size; r++) {
                      var n = void 0;
                      switch (e) {
                        case 0:
                          n = (r + t) % 2 == 0;
                          break;
                        case 1:
                          n = t % 2 == 0;
                          break;
                        case 2:
                          n = r % 3 == 0;
                          break;
                        case 3:
                          n = (r + t) % 3 == 0;
                          break;
                        case 4:
                          n = (Math.floor(r / 3) + Math.floor(t / 2)) % 2 == 0;
                          break;
                        case 5:
                          n = ((r * t) % 2) + ((r * t) % 3) == 0;
                          break;
                        case 6:
                          n = (((r * t) % 2) + ((r * t) % 3)) % 2 == 0;
                          break;
                        case 7:
                          n = (((r + t) % 2) + ((r * t) % 3)) % 2 == 0;
                          break;
                        default:
                          throw Error("Unreachable");
                      }
                      !this.isFunction[t][r] &&
                        n &&
                        (this.modules[t][r] = !this.modules[t][r]);
                    }
                },
              },
              {
                key: "getPenaltyScore",
                value: function () {
                  for (var e = 0, r = 0; r < this.size; r++) {
                    for (
                      var n = !1, o = 0, a = [0, 0, 0, 0, 0, 0, 0], s = 0;
                      s < this.size;
                      s++
                    )
                      this.modules[r][s] == n
                        ? 5 == ++o
                          ? (e += t.PENALTY_N1)
                          : o > 5 && e++
                        : (this.finderPenaltyAddHistory(o, a),
                          n ||
                            (e +=
                              this.finderPenaltyCountPatterns(a) *
                              t.PENALTY_N3),
                          (n = this.modules[r][s]),
                          (o = 1));
                    e +=
                      this.finderPenaltyTerminateAndCount(n, o, a) *
                      t.PENALTY_N3;
                  }
                  for (var u = 0; u < this.size; u++) {
                    for (
                      var h = !1, l = 0, f = [0, 0, 0, 0, 0, 0, 0], d = 0;
                      d < this.size;
                      d++
                    )
                      this.modules[d][u] == h
                        ? 5 == ++l
                          ? (e += t.PENALTY_N1)
                          : l > 5 && e++
                        : (this.finderPenaltyAddHistory(l, f),
                          h ||
                            (e +=
                              this.finderPenaltyCountPatterns(f) *
                              t.PENALTY_N3),
                          (h = this.modules[d][u]),
                          (l = 1));
                    e +=
                      this.finderPenaltyTerminateAndCount(h, l, f) *
                      t.PENALTY_N3;
                  }
                  for (var v = 0; v < this.size - 1; v++)
                    for (var c = 0; c < this.size - 1; c++) {
                      var m = this.modules[v][c];
                      m == this.modules[v][c + 1] &&
                        m == this.modules[v + 1][c] &&
                        m == this.modules[v + 1][c + 1] &&
                        (e += t.PENALTY_N2);
                    }
                  var _ = 0,
                    g = !0,
                    y = !1,
                    E = void 0;
                  try {
                    for (
                      var M, C = this.modules[Symbol.iterator]();
                      !(g = (M = C.next()).done);
                      g = !0
                    )
                      _ = M.value.reduce(function (e, t) {
                        return e + +!!t;
                      }, _);
                  } catch (e) {
                    (y = !0), (E = e);
                  } finally {
                    try {
                      g || null == C.return || C.return();
                    } finally {
                      if (y) throw E;
                    }
                  }
                  var R = this.size * this.size,
                    N = Math.ceil(Math.abs(20 * _ - 10 * R) / R) - 1;
                  return (
                    i(0 <= N && N <= 9),
                    i(0 <= (e += N * t.PENALTY_N4) && e <= 2568888),
                    e
                  );
                },
              },
              {
                key: "getAlignmentPatternPositions",
                value: function () {
                  if (1 == this.version) return [];
                  for (
                    var e = Math.floor(this.version / 7) + 2,
                      t =
                        2 *
                        Math.floor(
                          (8 * this.version + 3 * e + 5) / (4 * e - 4),
                        ),
                      r = [6],
                      n = this.size - 7;
                    r.length < e;
                    n -= t
                  )
                    r.splice(1, 0, n);
                  return r;
                },
              },
              {
                key: "finderPenaltyCountPatterns",
                value: function (e) {
                  var t = e[1];
                  i(t <= 3 * this.size);
                  var r =
                    t > 0 &&
                    e[2] == t &&
                    e[3] == 3 * t &&
                    e[4] == t &&
                    e[5] == t;
                  return (
                    (r && e[0] >= 4 * t && e[6] >= t ? 1 : 0) +
                    (r && e[6] >= 4 * t && e[0] >= t ? 1 : 0)
                  );
                },
              },
              {
                key: "finderPenaltyTerminateAndCount",
                value: function (e, t, r) {
                  return (
                    e && (this.finderPenaltyAddHistory(t, r), (t = 0)),
                    (t += this.size),
                    this.finderPenaltyAddHistory(t, r),
                    this.finderPenaltyCountPatterns(r)
                  );
                },
              },
              {
                key: "finderPenaltyAddHistory",
                value: function (e, t) {
                  0 == t[0] && (e += this.size), t.pop(), t.unshift(e);
                },
              },
            ],
            [
              {
                key: "encodeText",
                value: function (r, n) {
                  var i = e.QrSegment.makeSegments(r);
                  return t.encodeSegments(i, n);
                },
              },
              {
                key: "encodeBinary",
                value: function (r, n) {
                  var i = e.QrSegment.makeBytes(r);
                  return t.encodeSegments([i], n);
                },
              },
              {
                key: "encodeSegments",
                value: function (e, n) {
                  var a =
                      arguments.length > 2 && void 0 !== arguments[2]
                        ? arguments[2]
                        : 1,
                    s =
                      arguments.length > 3 && void 0 !== arguments[3]
                        ? arguments[3]
                        : 40,
                    u =
                      arguments.length > 4 && void 0 !== arguments[4]
                        ? arguments[4]
                        : -1,
                    h =
                      !(arguments.length > 5) ||
                      void 0 === arguments[5] ||
                      arguments[5];
                  if (
                    !(t.MIN_VERSION <= a && a <= s && s <= t.MAX_VERSION) ||
                    u < -1 ||
                    u > 7
                  )
                    throw RangeError("Invalid value");
                  for (E = a; ; E++) {
                    var l = 8 * t.getNumDataCodewords(E, n),
                      f = o.getTotalBits(e, E);
                    if (f <= l) {
                      M = f;
                      break;
                    }
                    if (E >= s) throw RangeError("Data too long");
                  }
                  for (
                    var d = 0, v = [t.Ecc.MEDIUM, t.Ecc.QUARTILE, t.Ecc.HIGH];
                    d < v.length;
                    d++
                  ) {
                    var c = v[d];
                    h && M <= 8 * t.getNumDataCodewords(E, c) && (n = c);
                  }
                  var m = [],
                    _ = !0,
                    g = !1,
                    y = void 0;
                  try {
                    for (
                      var E, M, C, R = e[Symbol.iterator]();
                      !(_ = (C = R.next()).done);
                      _ = !0
                    ) {
                      var N = C.value;
                      r(N.mode.modeBits, 4, m),
                        r(N.numChars, N.mode.numCharCountBits(E), m);
                      var w = !0,
                        A = !1,
                        k = void 0;
                      try {
                        for (
                          var P, p = N.getData()[Symbol.iterator]();
                          !(w = (P = p.next()).done);
                          w = !0
                        ) {
                          var I = P.value;
                          m.push(I);
                        }
                      } catch (e) {
                        (A = !0), (k = e);
                      } finally {
                        try {
                          w || null == p.return || p.return();
                        } finally {
                          if (A) throw k;
                        }
                      }
                    }
                  } catch (e) {
                    (g = !0), (y = e);
                  } finally {
                    try {
                      _ || null == R.return || R.return();
                    } finally {
                      if (g) throw y;
                    }
                  }
                  i(m.length == M);
                  var S = 8 * t.getNumDataCodewords(E, n);
                  i(m.length <= S),
                    r(0, Math.min(4, S - m.length), m),
                    r(0, (8 - (m.length % 8)) % 8, m),
                    i(m.length % 8 == 0);
                  for (var O = 236; m.length < S; O ^= 253) r(O, 8, m);
                  for (var B = []; 8 * B.length < m.length; ) B.push(0);
                  return (
                    m.forEach(function (e, t) {
                      return (B[t >>> 3] |= e << (7 - (7 & t)));
                    }),
                    new t(E, n, B, u)
                  );
                },
              },
              {
                key: "getNumRawDataModules",
                value: function (e) {
                  if (e < t.MIN_VERSION || e > t.MAX_VERSION)
                    throw RangeError("Version number out of range");
                  var r = (16 * e + 128) * e + 64;
                  if (e >= 2) {
                    var n = Math.floor(e / 7) + 2;
                    (r -= (25 * n - 10) * n - 55), e >= 7 && (r -= 36);
                  }
                  return i(208 <= r && r <= 29648), r;
                },
              },
              {
                key: "getNumDataCodewords",
                value: function (e, r) {
                  return (
                    Math.floor(t.getNumRawDataModules(e) / 8) -
                    t.ECC_CODEWORDS_PER_BLOCK[r.ordinal][e] *
                      t.NUM_ERROR_CORRECTION_BLOCKS[r.ordinal][e]
                  );
                },
              },
              {
                key: "reedSolomonComputeDivisor",
                value: function (e) {
                  if (e < 1 || e > 255) throw RangeError("Degree out of range");
                  for (var r = [], n = 0; n < e - 1; n++) r.push(0);
                  r.push(1);
                  for (var i = 1, o = 0; o < e; o++) {
                    for (var a = 0; a < r.length; a++)
                      (r[a] = t.reedSolomonMultiply(r[a], i)),
                        a + 1 < r.length && (r[a] ^= r[a + 1]);
                    i = t.reedSolomonMultiply(i, 2);
                  }
                  return r;
                },
              },
              {
                key: "reedSolomonComputeRemainder",
                value: function (e, r) {
                  var n = r.map(function (e) {
                      return 0;
                    }),
                    i = !0,
                    o = !1,
                    a = void 0;
                  try {
                    for (
                      var s, u = e[Symbol.iterator]();
                      !(i = (s = u.next()).done);
                      i = !0
                    )
                      !(function () {
                        var e = s.value ^ n.shift();
                        n.push(0),
                          r.forEach(function (r, i) {
                            return (n[i] ^= t.reedSolomonMultiply(r, e));
                          });
                      })();
                  } catch (e) {
                    (o = !0), (a = e);
                  } finally {
                    try {
                      i || null == u.return || u.return();
                    } finally {
                      if (o) throw a;
                    }
                  }
                  return n;
                },
              },
              {
                key: "reedSolomonMultiply",
                value: function (e, t) {
                  if (e >>> 8 != 0 || t >>> 8 != 0)
                    throw RangeError("Byte out of range");
                  for (var r = 0, n = 7; n >= 0; n--)
                    r = (r << 1) ^ ((r >>> 7) * 285) ^ (((t >>> n) & 1) * e);
                  return i(r >>> 8 == 0), r;
                },
              },
            ],
          ),
          t
        );
      })();
      function r(e, t, r) {
        if (t < 0 || t > 31 || e >>> t != 0)
          throw RangeError("Value out of range");
        for (var n = t - 1; n >= 0; n--) r.push((e >>> n) & 1);
      }
      function n(e, t) {
        return ((e >>> t) & 1) != 0;
      }
      function i(e) {
        if (!e) throw Error("Assertion error");
      }
      h._(t, "MIN_VERSION", 1),
        h._(t, "MAX_VERSION", 40),
        h._(t, "PENALTY_N1", 3),
        h._(t, "PENALTY_N2", 3),
        h._(t, "PENALTY_N3", 40),
        h._(t, "PENALTY_N4", 10),
        h._(t, "ECC_CODEWORDS_PER_BLOCK", [
          [
            -1, 7, 10, 15, 20, 26, 18, 20, 24, 30, 18, 20, 24, 26, 30, 22, 24,
            28, 30, 28, 28, 28, 28, 30, 30, 26, 28, 30, 30, 30, 30, 30, 30, 30,
            30, 30, 30, 30, 30, 30, 30,
          ],
          [
            -1, 10, 16, 26, 18, 24, 16, 18, 22, 22, 26, 30, 22, 22, 24, 24, 28,
            28, 26, 26, 26, 26, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28,
            28, 28, 28, 28, 28, 28, 28,
          ],
          [
            -1, 13, 22, 18, 26, 18, 24, 18, 22, 20, 24, 28, 26, 24, 20, 30, 24,
            28, 28, 26, 30, 28, 30, 30, 30, 30, 28, 30, 30, 30, 30, 30, 30, 30,
            30, 30, 30, 30, 30, 30, 30,
          ],
          [
            -1, 17, 28, 22, 16, 22, 28, 26, 26, 24, 28, 24, 28, 22, 24, 24, 30,
            28, 28, 26, 28, 30, 24, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30,
            30, 30, 30, 30, 30, 30, 30,
          ],
        ]),
        h._(t, "NUM_ERROR_CORRECTION_BLOCKS", [
          [
            -1, 1, 1, 1, 1, 1, 2, 2, 2, 2, 4, 4, 4, 4, 4, 6, 6, 6, 6, 7, 8, 8,
            9, 9, 10, 12, 12, 12, 13, 14, 15, 16, 17, 18, 19, 19, 20, 21, 22,
            24, 25,
          ],
          [
            -1, 1, 1, 1, 2, 2, 4, 4, 4, 5, 5, 5, 8, 9, 9, 10, 10, 11, 13, 14,
            16, 17, 17, 18, 20, 21, 23, 25, 26, 28, 29, 31, 33, 35, 37, 38, 40,
            43, 45, 47, 49,
          ],
          [
            -1, 1, 1, 2, 2, 4, 4, 6, 6, 8, 8, 8, 10, 12, 16, 12, 17, 16, 18, 21,
            20, 23, 23, 25, 27, 29, 34, 34, 35, 38, 40, 43, 45, 48, 51, 53, 56,
            59, 62, 65, 68,
          ],
          [
            -1, 1, 1, 2, 4, 4, 4, 5, 6, 8, 8, 11, 11, 16, 16, 18, 16, 19, 21,
            25, 25, 25, 34, 30, 32, 35, 37, 40, 42, 45, 48, 51, 54, 57, 60, 63,
            66, 70, 74, 77, 81,
          ],
        ]),
        (e.QrCode = t);
      var o = /*#__PURE__*/ (function () {
        function e(t, r, n) {
          if (
            (s._(this, e),
            h._(this, "mode", void 0),
            h._(this, "numChars", void 0),
            h._(this, "bitData", void 0),
            (this.mode = t),
            (this.numChars = r),
            (this.bitData = n),
            r < 0)
          )
            throw RangeError("Invalid argument");
          this.bitData = n.slice();
        }
        return (
          u._(
            e,
            [
              {
                key: "getData",
                value: function () {
                  return this.bitData.slice();
                },
              },
            ],
            [
              {
                key: "makeBytes",
                value: function (t) {
                  var n = [],
                    i = !0,
                    o = !1,
                    a = void 0;
                  try {
                    for (
                      var s, u = t[Symbol.iterator]();
                      !(i = (s = u.next()).done);
                      i = !0
                    ) {
                      var h = s.value;
                      r(h, 8, n);
                    }
                  } catch (e) {
                    (o = !0), (a = e);
                  } finally {
                    try {
                      i || null == u.return || u.return();
                    } finally {
                      if (o) throw a;
                    }
                  }
                  return new e(e.Mode.BYTE, t.length, n);
                },
              },
              {
                key: "makeNumeric",
                value: function (t) {
                  if (!e.isNumeric(t))
                    throw RangeError("String contains non-numeric characters");
                  for (var n = [], i = 0; i < t.length; ) {
                    var o = Math.min(t.length - i, 3);
                    r(parseInt(t.substring(i, i + o), 10), 3 * o + 1, n),
                      (i += o);
                  }
                  return new e(e.Mode.NUMERIC, t.length, n);
                },
              },
              {
                key: "makeAlphanumeric",
                value: function (t) {
                  if (!e.isAlphanumeric(t))
                    throw RangeError(
                      "String contains unencodable characters in alphanumeric mode",
                    );
                  var n,
                    i = [];
                  for (n = 0; n + 2 <= t.length; n += 2) {
                    var o = 45 * e.ALPHANUMERIC_CHARSET.indexOf(t.charAt(n));
                    r(
                      (o += e.ALPHANUMERIC_CHARSET.indexOf(t.charAt(n + 1))),
                      11,
                      i,
                    );
                  }
                  return (
                    n < t.length &&
                      r(e.ALPHANUMERIC_CHARSET.indexOf(t.charAt(n)), 6, i),
                    new e(e.Mode.ALPHANUMERIC, t.length, i)
                  );
                },
              },
              {
                key: "makeSegments",
                value: function (t) {
                  return "" == t
                    ? []
                    : e.isNumeric(t)
                      ? [e.makeNumeric(t)]
                      : e.isAlphanumeric(t)
                        ? [e.makeAlphanumeric(t)]
                        : [e.makeBytes(e.toUtf8ByteArray(t))];
                },
              },
              {
                key: "makeEci",
                value: function (t) {
                  var n = [];
                  if (t < 0)
                    throw RangeError("ECI assignment value out of range");
                  if (t < 128) r(t, 8, n);
                  else if (t < 16384) r(2, 2, n), r(t, 14, n);
                  else if (t < 1e6) r(6, 3, n), r(t, 21, n);
                  else throw RangeError("ECI assignment value out of range");
                  return new e(e.Mode.ECI, 0, n);
                },
              },
              {
                key: "isNumeric",
                value: function (t) {
                  return e.NUMERIC_REGEX.test(t);
                },
              },
              {
                key: "isAlphanumeric",
                value: function (t) {
                  return e.ALPHANUMERIC_REGEX.test(t);
                },
              },
              {
                key: "getTotalBits",
                value: function (e, t) {
                  var r = 0,
                    n = !0,
                    i = !1,
                    o = void 0;
                  try {
                    for (
                      var a, s = e[Symbol.iterator]();
                      !(n = (a = s.next()).done);
                      n = !0
                    ) {
                      var u = a.value,
                        h = u.mode.numCharCountBits(t);
                      if (u.numChars >= 1 << h) return 1 / 0;
                      r += 4 + h + u.bitData.length;
                    }
                  } catch (e) {
                    (i = !0), (o = e);
                  } finally {
                    try {
                      n || null == s.return || s.return();
                    } finally {
                      if (i) throw o;
                    }
                  }
                  return r;
                },
              },
              {
                key: "toUtf8ByteArray",
                value: function (e) {
                  e = encodeURI(e);
                  for (var t = [], r = 0; r < e.length; r++)
                    "%" != e.charAt(r)
                      ? t.push(e.charCodeAt(r))
                      : (t.push(parseInt(e.substring(r + 1, r + 3), 16)),
                        (r += 2));
                  return t;
                },
              },
            ],
          ),
          e
        );
      })();
      h._(o, "NUMERIC_REGEX", /^[0-9]*$/),
        h._(o, "ALPHANUMERIC_REGEX", /^[A-Z0-9 $%*+.\/:-]*$/),
        h._(
          o,
          "ALPHANUMERIC_CHARSET",
          "0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ $%*+-./:",
        ),
        (e.QrSegment = o);
    })(a || (a = {})),
      (t = (e = a || (a = {})).QrCode || (e.QrCode = {})),
      (r = function e(t, r) {
        s._(this, e),
          h._(this, "ordinal", void 0),
          h._(this, "formatBits", void 0),
          (this.ordinal = t),
          (this.formatBits = r);
      }),
      h._(r, "LOW", new r(0, 1)),
      h._(r, "MEDIUM", new r(1, 0)),
      h._(r, "QUARTILE", new r(2, 3)),
      h._(r, "HIGH", new r(3, 2)),
      (t.Ecc = r),
      (i = (n = a || (a = {})).QrSegment || (n.QrSegment = {})),
      (o = /*#__PURE__*/ (function () {
        function e(t, r) {
          s._(this, e),
            h._(this, "modeBits", void 0),
            h._(this, "numBitsCharCount", void 0),
            (this.modeBits = t),
            (this.numBitsCharCount = r);
        }
        return (
          u._(e, [
            {
              key: "numCharCountBits",
              value: function (e) {
                return this.numBitsCharCount[Math.floor((e + 7) / 17)];
              },
            },
          ]),
          e
        );
      })()),
      h._(o, "NUMERIC", new o(1, [10, 12, 14])),
      h._(o, "ALPHANUMERIC", new o(2, [9, 11, 13])),
      h._(o, "BYTE", new o(4, [8, 16, 16])),
      h._(o, "KANJI", new o(8, [8, 10, 12])),
      h._(o, "ECI", new o(7, [0, 0, 0])),
      (i.Mode = o);
  })(null, module, module.exports);
module.exports = module.exports.qrcodegen;