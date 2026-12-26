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
function _toConsumableArray(arr) {
  if (Array.isArray(arr)) return arr.slice();
  if (arr && typeof arr[Symbol.iterator] === 'function') return Array.from(arr);
  if (arr && typeof arr.length === 'number') return Array.prototype.slice.call(arr);
  return [];
}
function _slicedToArray(arr, i) {
  var a = _toConsumableArray(arr);
  return i === 2 ? [a[0], a[1]] : a.slice(0, i);
}
function _objectSpread(target) {
  for (var i = 1; i < arguments.length; i++) {
    var src = arguments[i] || {};
    for (var k in src) if (Object.prototype.hasOwnProperty.call(src, k)) target[k] = src[k];
  }
  return target;
}
var __shim = {
  _class_call_check: _classCallCheck,
  _class_call_check_js: _classCallCheck,
  _create_class: _createClass,
  _create_class_js: _createClass,
  _define_property: _defineProperty,
  _define_property_js: _defineProperty,
  _to_consumable_array: _toConsumableArray,
  _to_consumable_array_js: _toConsumableArray,
  _sliced_to_array: _slicedToArray,
  _sliced_to_array_js: _slicedToArray,
  _object_spread: _objectSpread,
  _object_spread_js: _objectSpread,
};
function __req(name) {
  var key = String(name).replace('@swc/runtime/', '').replace(/\.js$/, '');
  if (__shim[key]) return { _: __shim[key] };
  throw new Error('未支持的运行时依赖: ' + name);
}

    "use strict";
    Object.defineProperty(exports, "__esModule", { value: !0 }),
      Object.defineProperty(exports, "sm4Decrypt", {
        enumerable: !0,
        get: function () {
          return u;
        },
      });
    var r = __req("@swc/runtime/_to_consumable_array.js"),
      e = [
        214, 144, 233, 254, 204, 225, 61, 183, 22, 182, 20, 194, 40, 251, 44, 5,
        43, 103, 154, 118, 42, 190, 4, 195, 170, 68, 19, 38, 73, 134, 6, 153,
        156, 66, 80, 244, 145, 239, 152, 122, 51, 84, 11, 67, 237, 207, 172, 98,
        228, 179, 28, 169, 201, 8, 232, 149, 128, 223, 148, 250, 117, 143, 63,
        166, 71, 7, 167, 252, 243, 115, 23, 186, 131, 89, 60, 25, 230, 133, 79,
        168, 104, 107, 129, 178, 113, 100, 218, 139, 248, 235, 15, 75, 112, 86,
        157, 53, 30, 36, 14, 94, 99, 88, 209, 162, 37, 34, 124, 59, 1, 33, 120,
        135, 212, 0, 70, 87, 159, 211, 39, 82, 76, 54, 2, 231, 160, 196, 200,
        158, 234, 191, 138, 210, 64, 199, 56, 181, 163, 247, 242, 206, 249, 97,
        21, 161, 224, 174, 93, 164, 155, 52, 26, 85, 173, 147, 50, 48, 245, 140,
        177, 227, 29, 246, 226, 46, 130, 102, 202, 96, 192, 41, 35, 171, 13, 83,
        78, 111, 213, 219, 55, 69, 222, 253, 142, 47, 3, 255, 106, 114, 109,
        108, 91, 81, 141, 27, 175, 146, 187, 221, 188, 127, 17, 217, 92, 65, 31,
        16, 90, 216, 10, 193, 49, 136, 165, 205, 123, 189, 45, 116, 208, 18,
        184, 229, 180, 176, 137, 105, 151, 74, 12, 150, 119, 126, 101, 185, 241,
        9, 197, 110, 198, 132, 24, 240, 125, 236, 58, 220, 77, 32, 121, 238, 95,
        62, 215, 203, 57, 72,
      ],
      t = [
        462357, 0x1c232a31, 0x383f464d, 0x545b6269, 0x70777e85, 0x8c939aa1,
        0xa8afb6bd, 0xc4cbd2d9, 0xe0e7eef5, 0xfc030a11, 0x181f262d, 0x343b4249,
        0x50575e65, 0x6c737a81, 0x888f969d, 0xa4abb2b9, 0xc0c7ced5, 0xdce3eaf1,
        0xf8ff060d, 0x141b2229, 0x30373e45, 0x4c535a61, 0x686f767d, 0x848b9299,
        0xa0a7aeb5, 0xbcc3cad1, 0xd8dfe6ed, 0xf4fb0209, 0x10171e25, 0x2c333a41,
        0x484f565d, 0x646b7279,
      ];
    function n(r) {
      for (var e = [], t = 0, n = r.length; t < n; t += 2)
        e.push(parseInt(r.substr(t, 2), 16));
      return e;
    }
    function o(r, e) {
      var t = 31 & e;
      return (r << t) | (r >>> (32 - t));
    }
    function i(r) {
      return (
        ((255 & e[(r >>> 24) & 255]) << 24) |
        ((255 & e[(r >>> 16) & 255]) << 16) |
        ((255 & e[(r >>> 8) & 255]) << 8) |
        (255 & e[255 & r])
      );
    }
    function f(r) {
      return r ^ o(r, 2) ^ o(r, 10) ^ o(r, 18) ^ o(r, 24);
    }
    function a(r) {
      return r ^ o(r, 13) ^ o(r, 23);
    }
    function u(e, o, u) {
      return (function (e, o, u) {
        var c =
            arguments.length > 3 && void 0 !== arguments[3] ? arguments[3] : {},
          s = c.padding,
          p = void 0 === s ? "pkcs#7" : s,
          d = c.mode,
          x = c.iv,
          h = void 0 === x ? [] : x,
          v = c.output;
        if (
          "cbc" === d &&
          ("string" == typeof h && (h = n(h)), 16 !== h.length)
        )
          throw Error("iv is invalid");
        if (("string" == typeof o && (o = n(o)), 16 !== o.length))
          throw Error("key is invalid");
        if (
          ((e =
            "string" == typeof e
              ? 0 !== u
                ? (function (r) {
                    for (var e = [], t = 0, n = r.length; t < n; t++) {
                      var o = r.codePointAt(t);
                      if (o <= 127) e.push(o);
                      else if (o <= 2047)
                        e.push(192 | (o >>> 6)), e.push(128 | (63 & o));
                      else if (o <= 55295 || (o >= 57344 && o <= 65535))
                        e.push(224 | (o >>> 12)),
                          e.push(128 | ((o >>> 6) & 63)),
                          e.push(128 | (63 & o));
                      else if (o >= 65536 && o <= 1114111)
                        t++,
                          e.push(240 | ((o >>> 18) & 28)),
                          e.push(128 | ((o >>> 12) & 63)),
                          e.push(128 | ((o >>> 6) & 63)),
                          e.push(128 | (63 & o));
                      else throw (e.push(o), Error("input is not supported"));
                    }
                    return e;
                  })(e)
                : n(e)
              : r._(e)),
          ("pkcs#5" === p || "pkcs#7" === p) && 0 !== u)
        )
          for (var b = 16 - (e.length % 16), l = 0; l < b; l++) e.push(b);
        var g = Array(32);
        !(function (r, e, n) {
          for (var o = [, , , ,], f = [, , , ,], u = 0; u < 4; u++)
            (f[0] = 255 & r[0 + 4 * u]),
              (f[1] = 255 & r[1 + 4 * u]),
              (f[2] = 255 & r[2 + 4 * u]),
              (f[3] = 255 & r[3 + 4 * u]),
              (o[u] = (f[0] << 24) | (f[1] << 16) | (f[2] << 8) | f[3]);
          (o[0] ^= 0xa3b1bac6),
            (o[1] ^= 0x56aa3350),
            (o[2] ^= 0x677d9197),
            (o[3] ^= 0xb27022dc);
          for (var c, s = 0; s < 32; s += 4)
            (c = o[1] ^ o[2] ^ o[3] ^ t[s + 0]),
              (e[s + 0] = o[0] ^= a(i(c))),
              (c = o[2] ^ o[3] ^ o[0] ^ t[s + 1]),
              (e[s + 1] = o[1] ^= a(i(c))),
              (c = o[3] ^ o[0] ^ o[1] ^ t[s + 2]),
              (e[s + 2] = o[2] ^= a(i(c))),
              (c = o[0] ^ o[1] ^ o[2] ^ t[s + 3]),
              (e[s + 3] = o[3] ^= a(i(c)));
          if (0 === n)
            for (var p, d = 0; d < 16; d++)
              (p = e[d]), (e[d] = e[31 - d]), (e[31 - d] = p);
        })(o, g, u);
        for (var y = [], m = h, P = e.length, _ = 0; P >= 16; ) {
          var k = e.slice(_, _ + 16),
            w = Array(16);
          if ("cbc" === d)
            for (var S = 0; S < 16; S++) 0 !== u && (k[S] ^= m[S]);
          !(function (r, e, t) {
            for (var n = [, , , ,], o = [, , , ,], a = 0; a < 4; a++)
              (o[0] = 255 & r[4 * a]),
                (o[1] = 255 & r[4 * a + 1]),
                (o[2] = 255 & r[4 * a + 2]),
                (o[3] = 255 & r[4 * a + 3]),
                (n[a] = (o[0] << 24) | (o[1] << 16) | (o[2] << 8) | o[3]);
            for (var u, c = 0; c < 32; c += 4)
              (u = n[1] ^ n[2] ^ n[3] ^ t[c + 0]),
                (n[0] ^= f(i(u))),
                (u = n[2] ^ n[3] ^ n[0] ^ t[c + 1]),
                (n[1] ^= f(i(u))),
                (u = n[3] ^ n[0] ^ n[1] ^ t[c + 2]),
                (n[2] ^= f(i(u))),
                (u = n[0] ^ n[1] ^ n[2] ^ t[c + 3]),
                (n[3] ^= f(i(u)));
            for (var s = 0; s < 16; s += 4)
              (e[s] = (n[3 - s / 4] >>> 24) & 255),
                (e[s + 1] = (n[3 - s / 4] >>> 16) & 255),
                (e[s + 2] = (n[3 - s / 4] >>> 8) & 255),
                (e[s + 3] = 255 & n[3 - s / 4]);
          })(k, w, g);
          for (var j = 0; j < 16; j++)
            "cbc" === d && 0 === u && (w[j] ^= m[j]), (y[_ + j] = w[j]);
          "cbc" === d && (m = 0 !== u ? w : k), (P -= 16), (_ += 16);
        }
        if (("pkcs#5" === p || "pkcs#7" === p) && 0 === u) {
          for (var C = y.length, E = y[C - 1], A = 1; A <= E; A++)
            if (y[C - A] !== E) throw Error("padding is invalid");
          y.splice(C - E, E);
        }
        if ("array" === (void 0 === v ? "string" : v)) return y;
        if (0 !== u)
          return y
            .map(function (r) {
              return 1 === (r = r.toString(16)).length ? "0" + r : r;
            })
            .join("");
        for (var O = [], q = 0, D = y.length; q < D; q++)
          y[q] >= 240 && y[q] <= 247
            ? (O.push(
                String.fromCodePoint(
                  ((7 & y[q]) << 18) +
                    ((63 & y[q + 1]) << 12) +
                    ((63 & y[q + 2]) << 6) +
                    (63 & y[q + 3]),
                ),
              ),
              (q += 3))
            : y[q] >= 224 && y[q] <= 239
              ? (O.push(
                  String.fromCodePoint(
                    ((15 & y[q]) << 12) +
                      ((63 & y[q + 1]) << 6) +
                      (63 & y[q + 2]),
                  ),
                ),
                (q += 2))
              : y[q] >= 192 && y[q] <= 223
                ? (O.push(
                    String.fromCodePoint(((31 & y[q]) << 6) + (63 & y[q + 1])),
                  ),
                  q++)
                : O.push(String.fromCodePoint(y[q]));
        return O.join("");
      })(e, o, 0, u);
    }
  })(null, module, module.exports);
module.exports = module.exports.sm4Decrypt;