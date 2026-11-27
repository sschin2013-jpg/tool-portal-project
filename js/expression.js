// Formula parser for the function grapher.
//
// Turns text like "2x + sin(x)" into a JavaScript function of x.
// It never runs the typed text as code (no eval); it reads the text itself
// piece by piece and builds the calculation from known parts only.
//
// Supported: numbers, x, pi, e, + - * / ^, brackets, implicit multiplication (2x, 3(x+1)),
// and the functions sin, cos, tan, sqrt, abs, ln, log (base 10), exp. Angles are in radians.
(function (root) {
  "use strict";

  var FUNCTIONS = {
    sin: Math.sin,
    cos: Math.cos,
    tan: Math.tan,
    sqrt: Math.sqrt,
    abs: Math.abs,
    ln: Math.log,
    log: Math.log10,
    exp: Math.exp
  };
  var CONSTANTS = { pi: Math.PI, e: Math.E };

  // Every name the formula may contain, longest first so "exp" wins over "e".
  var NAMES = ["x"].concat(Object.keys(CONSTANTS), Object.keys(FUNCTIONS)).sort(function (a, b) {
    return b.length - a.length;
  });

  function ParseError(message) {
    this.message = message;
  }

  // Split a run of letters like "xsin" into known names ("x", "sin"). Returns null if impossible.
  function splitName(word) {
    var parts = [];
    var i = 0;
    while (i < word.length) {
      var found = null;
      for (var n = 0; n < NAMES.length; n++) {
        if (word.indexOf(NAMES[n], i) === i) {
          found = NAMES[n];
          break;
        }
      }
      if (!found) return null;
      parts.push(found);
      i += found.length;
    }
    return parts;
  }

  // Step 1: cut the text into tokens (numbers, names, operators, brackets).
  function tokenize(src) {
    var tokens = [];
    var i = 0;
    while (i < src.length) {
      var ch = src.charAt(i);
      var rest = src.slice(i);

      if (/\s/.test(ch)) {
        i++;
      } else if (/[0-9.]/.test(ch)) {
        var num = /^(\d+\.?\d*|\.\d+)/.exec(rest);
        if (!num) throw new ParseError('I don\'t understand "." here. Numbers look like 3 or 2.5.');
        tokens.push({ type: "num", value: parseFloat(num[0]), text: num[0] });
        i += num[0].length;
      } else if (/[a-z]/i.test(ch)) {
        var word = /^[a-z]+/i.exec(rest)[0];
        var parts = splitName(word.toLowerCase());
        if (!parts) {
          throw new ParseError(
            'I don\'t know what "' + word + '" means. You can use x, pi, e, and the functions ' +
            "sin, cos, tan, sqrt, abs, ln, log and exp."
          );
        }
        for (var p = 0; p < parts.length; p++) {
          tokens.push({ type: "name", name: parts[p], text: parts[p] });
        }
        i += word.length;
      } else if ("+-*/^".indexOf(ch) !== -1) {
        tokens.push({ type: "op", text: ch });
        i++;
      } else if (ch === "(") {
        tokens.push({ type: "lparen", text: ch });
        i++;
      } else if (ch === ")") {
        tokens.push({ type: "rparen", text: ch });
        i++;
      } else {
        throw new ParseError('I don\'t understand the character "' + ch + '".');
      }
    }
    return tokens;
  }

  // Step 2: read the tokens following the usual order of operations and build a function.
  // Order, loosest to tightest: + -   then   * / (and implicit multiplication)   then   unary -   then   ^
  function build(tokens) {
    var pos = 0;

    function peek() {
      return tokens[pos];
    }

    function isOp(token, chars) {
      return token && token.type === "op" && chars.indexOf(token.text) !== -1;
    }

    function expectCloseBracket() {
      var close = tokens[pos++];
      if (!close) {
        throw new ParseError('A bracket is not closed. Check that every "(" has a matching ")".');
      }
      if (close.type !== "rparen") {
        throw new ParseError('I don\'t understand "' + close.text + '" here.');
      }
    }

    function parseExpression() {
      var left = parseTerm();
      while (isOp(peek(), "+-")) {
        var op = tokens[pos++].text;
        left = combine(op, left, parseTerm());
      }
      return left;
    }

    function parseTerm() {
      var left = parseUnary();
      for (;;) {
        var t = peek();
        if (isOp(t, "*/")) {
          pos++;
          left = combine(t.text, left, parseUnary());
        } else if (t && (t.type === "name" || t.type === "lparen")) {
          // Implicit multiplication: 2x, 3(x+1), x(x-1), 2sin(x)
          left = combine("*", left, parseUnary());
        } else {
          return left;
        }
      }
    }

    function parseUnary() {
      var t = peek();
      if (isOp(t, "+-")) {
        pos++;
        var operand = parseUnary();
        if (t.text === "+") return operand;
        return function (x) {
          return -operand(x);
        };
      }
      return parsePower();
    }

    function parsePower() {
      var base = parsePrimary();
      if (isOp(peek(), "^")) {
        pos++;
        var exponent = parseUnary(); // right-associative: 2^3^2 = 2^(3^2)
        return combine("^", base, exponent);
      }
      return base;
    }

    function parsePrimary() {
      var t = tokens[pos++];
      if (!t) {
        var last = tokens[tokens.length - 1];
        throw new ParseError(
          'The formula looks unfinished: something is missing after "' + (last ? last.text : "") + '".'
        );
      }

      if (t.type === "num") {
        return function () {
          return t.value;
        };
      }

      if (t.type === "name") {
        if (t.name === "x") {
          return function (x) {
            return x;
          };
        }
        if (CONSTANTS.hasOwnProperty(t.name)) {
          var constant = CONSTANTS[t.name];
          return function () {
            return constant;
          };
        }
        var fn = FUNCTIONS[t.name];
        var open = peek();
        if (!open || open.type !== "lparen") {
          throw new ParseError("Write functions with brackets, like " + t.name + "(x).");
        }
        pos++;
        var arg = parseExpression();
        expectCloseBracket();
        return function (x) {
          return fn(arg(x));
        };
      }

      if (t.type === "lparen") {
        var inner = parseExpression();
        expectCloseBracket();
        return inner;
      }

      if (t.type === "rparen") {
        throw new ParseError('There is a ")" without a matching "(".');
      }

      throw new ParseError('Something is missing before "' + t.text + '".');
    }

    function combine(op, a, b) {
      switch (op) {
        case "+":
          return function (x) {
            return a(x) + b(x);
          };
        case "-":
          return function (x) {
            return a(x) - b(x);
          };
        case "*":
          return function (x) {
            return a(x) * b(x);
          };
        case "/":
          return function (x) {
            return a(x) / b(x);
          };
        default:
          return function (x) {
            return Math.pow(a(x), b(x));
          };
      }
    }

    var result = parseExpression();
    if (pos < tokens.length) {
      var extra = tokens[pos];
      if (extra.type === "rparen") {
        throw new ParseError('There is a ")" without a matching "(".');
      }
      throw new ParseError('I don\'t understand "' + extra.text + '" here.');
    }
    return result;
  }

  // Public: parse(text) -> { ok: true, fn: function(x) } or { ok: false, message: "plain-language reason" }
  function parse(text) {
    var src = String(text == null ? "" : text);
    src = src
      .replace(/^\s*(y|f\(x\))\s*=/i, "") // allow a leading "y =" or "f(x) ="
      .replace(/−/g, "-") // proper minus sign
      .replace(/[×·⋅]/g, "*") // multiplication signs
      .replace(/÷/g, "/") // division sign
      .replace(/\*\*/g, "^"); // 2**3 style power

    if (!src.trim()) {
      return { ok: false, message: "Type a formula first, for example x^2 - 3." };
    }

    try {
      return { ok: true, fn: build(tokenize(src)) };
    } catch (err) {
      if (err instanceof ParseError) return { ok: false, message: err.message };
      throw err;
    }
  }

  var api = { parse: parse };
  if (typeof module !== "undefined" && module.exports) {
    module.exports = api;
  } else {
    root.Expression = api;
  }
})(typeof window !== "undefined" ? window : this);
