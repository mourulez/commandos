"""Lee Commandos.exe sin Ghidra: funciones, referencias, clases y mensajes.

    python tools/re/exe.py dis    5da150 [n]       desensambla una función, con cadenas y mensajes
    python tools/re/exe.py range  58bcd0 58bdd4    desensambla un tramo
    python tools/re/exe.py refs   UMBRAL '#SIRN'   quién usa una cadena, o un código de 4 letras
    python tools/re/exe.py callers 5da150          quién llama a una función, y en qué vtables está
    python tools/re/exe.py class  ClassAcBarrera   vtable, lector, msg, tick, claves, mensajes y sonidos
    python tools/re/exe.py classes Barrera         clases RTTI cuyo nombre contiene el texto
    python tools/re/exe.py msgs   4e2d90           mensajes que atiende o manda una función, y a qué llama

Las direcciones son virtuales, en hexadecimal. Necesita `pip install capstone numpy`. La ruta del
ejecutable sale de COMMANDOS_EXE. Lo que imprime son datos del ejecutable: hay que leerlos e
interpretarlos, y las listas de `class` son una pista, no una prueba (ver docs/formatos/ejecutable.md).
"""
import os
import re
import struct
import sys

import numpy as np
from capstone import CS_ARCH_X86, CS_MODE_32, Cs

sys.stdout.reconfigure(encoding='utf-8')
EXE = os.environ.get('COMMANDOS_EXE', r'C:\Program Files (x86)\Games\Commandos\Commandos.exe')
BASE = 0x400000
RDATA = (0x6D9000, 0x7B0000)
data = open(EXE, 'rb').read()
md = Cs(CS_ARCH_X86, CS_MODE_32)


def off(va):
    return va - BASE


def u32(va):
    return struct.unpack_from('<I', data, off(va))[0]


def cstr(va):
    o = off(va)
    return data[o:data.index(b'\0', o)].decode('latin-1')


def text_section():
    pe = struct.unpack_from('<I', data, 0x3C)[0]
    count, opt = struct.unpack_from('<H', data, pe + 6)[0], struct.unpack_from('<H', data, pe + 20)[0]
    for i in range(count):
        o = pe + 24 + opt + i * 40
        if data[o:o + 8].rstrip(b'\0') == b'.text':
            size, va = struct.unpack_from('<II', data, o + 8)
            return BASE + va, BASE + va + size
    raise SystemExit('no .text')


TEXT = text_section()
CODE = np.frombuffer(data[off(TEXT[0]):off(TEXT[1])], dtype=np.uint8).astype(np.int64)
# The message table: {id, name}. The sound table: {code, WAV, description}.
MSG = {u32(0x76BE68 + i * 8): cstr(u32(0x76BE68 + i * 8 + 4)) for i in range(0x244)}
SOUNDS = {u32(0x770C00 + i * 12) for i in range(65)}


def find(needle, lo=None, hi=None):
    end = off(hi) if hi else len(data)
    out, i = [], data.find(needle, off(lo) if lo else 0, end)
    while i != -1:
        out.append(i + BASE)
        i = data.find(needle, i + 1, end)
    return out


def dword(value, lo=None, hi=None):
    return find(struct.pack('<I', value), lo, hi)


def resolve(va):
    """Follows the incremental linker's E9 thunks."""
    while TEXT[0] <= va < TEXT[1] and data[off(va)] == 0xE9:
        va = va + 5 + struct.unpack_from('<i', data, off(va) + 1)[0]
    return va


def rel32(opcode, target):
    """The E8 calls or E9 jumps to `target`."""
    at = np.nonzero(CODE[:-5] == opcode)[0]
    rel = CODE[at + 1] | CODE[at + 2] << 8 | CODE[at + 3] << 16 | CODE[at + 4] << 24
    rel = np.where(rel >= 2**31, rel - 2**32, rel)
    return [int(TEXT[0] + i) for i in at[TEXT[0] + at + 5 + rel == target]]


def func_start(va):
    for i in range(off(va) - 1, off(va) - 0x3000, -1):
        if data[i] == 0xCC and data[i - 1] in (0xCC, 0xC3, 0x90):
            return i + 1 + BASE
    return None


def func_end(va, limit=0x4000):
    """Rough: the padding after a ret."""
    last = va
    for ins in md.disasm(data[off(va):off(va) + limit], va):
        last = ins.address + ins.size
        if ins.mnemonic == 'ret' and data[off(last)] in (0xCC, 0x90):
            break
    return last


def string_at(value):
    if not RDATA[0] <= value < RDATA[1]:
        return None
    try:
        s = cstr(value)
    except ValueError:
        return None
    return s if 2 < len(s) < 200 and all(31 < ord(c) < 255 or c in '\t\n' for c in s) else None


def notes(ins):
    if ins.mnemonic == 'call' and ins.op_str.startswith('0x'):
        return ['-> %x' % resolve(int(ins.op_str, 16))]
    out = []
    for token in re.findall(r'0x[0-9a-f]+', ins.op_str):
        value = int(token, 16)
        if ins.mnemonic.startswith('f'):
            if RDATA[0] <= value < 0x750000:
                kind = '<d' if 'qword' in ins.op_str else '<f'
                out.append('%g' % struct.unpack_from(kind, data, off(value))[0])
            continue
        s = string_at(value)
        # A small number may be a message's id or just a number: it is a hint.
        if ins.mnemonic in ('push', 'cmp') and value >= 0x40 and value in MSG:
            out.append(MSG[value] + '?')
        if s:
            out.append(repr(s))
        elif value > 0x20202020 and all(48 <= b <= 90 for b in struct.pack('>I', value)):
            out.append('#' + struct.pack('>I', value).decode())
    return out


def show(lo, hi, limit):
    for n, ins in enumerate(md.disasm(data[off(lo):off(hi)], lo)):
        if n >= limit:
            print('... hasta %x' % hi)
            return
        extra = notes(ins)
        print('%x  %s %s%s' % (ins.address, ins.mnemonic, ins.op_str, '   ; ' + ' '.join(extra) if extra else ''))


def rtti(pattern):
    """[(class, vtable)] of the classes whose RTTI name matches, primary vtables only."""
    out = []
    for m in re.finditer(rb'\.\?AV([A-Za-z0-9_@]+?)@@\0', data):
        name = m.group(1).decode()
        if not re.search(pattern, name):
            continue
        for ref in dword(m.start() - 8 + BASE):
            locator = ref - 12
            if u32(locator) == 0 and u32(locator + 4) == 0:
                out += [(name, vt + 4) for vt in dword(locator)]
    return out


def methods(vtable):
    out = []
    while TEXT[0] <= u32(vtable) < TEXT[1]:
        out.append(resolve(u32(vtable)))
        vtable += 4
    return out


def owners(func):
    """The vtables that hold a function or one of its thunks: (class, slot)."""
    out = []
    for va in [func] + rel32(0xE9, func):
        for ref in dword(va, 0x6DB000, 0x780000):
            start = ref
            while TEXT[0] <= u32(start - 4) < TEXT[1]:
                start -= 4
            try:
                out.append('%s[%d]' % (cstr(u32(u32(start - 4) + 12) + 8), (ref - start) // 4))
            except (struct.error, ValueError):
                pass
    return out


def cmd_refs(*words):
    for word in words:
        if word.startswith('#'):
            hits = {word: dword(struct.unpack('>I', word[1:].encode())[0], *TEXT)}
        else:
            hits = {'%s @%x' % (word, s + 1): dword(s + 1, *TEXT) for s in find(b'\0' + word.encode('latin-1') + b'\0')}
        for name, refs in hits.items() or {word: []}.items():
            print(name, ', '.join('%x en %x' % (r, func_start(r) or 0) for r in refs) or 'sin referencias')


def cmd_callers(va):
    func = int(va, 16)
    calls = [c for f in [func] + rel32(0xE9, func) for c in rel32(0xE8, f)]
    print('llaman:', ', '.join('%x en %x' % (c, func_start(c) or 0) for c in calls) or 'nadie')
    print('vtables:', ', '.join(owners(func)) or 'ninguna')


def cmd_class(*names):
    base = set(methods(rtti('^ClassAccion$')[0][1]))
    for name in names:
        found = rtti('^%s$' % re.escape(name))
        if not found:
            print('##', name, 'no existe')
            continue
        vtable = found[0][1]
        slots = methods(vtable)
        done, keys, messages, sounds = set(), {}, {}, {}

        def scan(func, depth):
            if func in done or func in base:
                return
            done.add(func)
            for ins in md.disasm(data[off(func):off(func_end(func, 0x3000))], func):
                if ins.mnemonic == 'call' and ins.op_str.startswith('0x') and depth:
                    callee = resolve(int(ins.op_str, 16))
                    if abs(callee - func) < 0x1800:
                        scan(callee, depth - 1)
                elif ins.mnemonic in ('push', 'mov'):
                    for token in re.findall(r'0x[0-9a-f]+$', ins.op_str):
                        value = int(token, 16)
                        s = string_at(value)
                        if value and value in SOUNDS:
                            sounds[struct.pack('>I', value).decode('latin-1')] = 1
                        elif s:
                            (messages if s.startswith('MSG') else keys)[s] = 1

        for func in slots[:14]:
            scan(func, 2)
        line = '## %s vt %x' % (name, vtable)
        if len(slots) > 4:  # slots of ClassAccion
            line += ' lector %x tick %x msg %x' % (slots[1], slots[3], slots[4])
        print(line)
        for label, values in (('claves', keys), ('mensajes', messages), ('sonidos', sounds)):
            print('  %s:' % label, ', '.join(values) or '-')


def cmd_msgs(va):
    func = int(va, 16)
    out = [['(antes)', []]]
    for ins in md.disasm(data[off(func):off(func_end(func))], func):
        for note in notes(ins):
            if note.startswith("'MSG"):
                out.append([note.strip("'"), []])
            elif not note.endswith('?'):
                out[-1][1].append(note.replace('-> ', ''))
    for name, rest in out:
        print(name, '→', ', '.join(rest))


def main():
    command, args = (sys.argv[1], sys.argv[2:]) if len(sys.argv) > 2 else ('', [])
    if command == 'dis':
        show(int(args[0], 16), func_end(int(args[0], 16)), int(args[1]) if len(args) > 1 else 400)
    elif command == 'range':
        show(int(args[0], 16), int(args[1], 16), 10**6)
    elif command == 'classes':
        for name, vtable in rtti(args[0]):
            print('%x %s' % (vtable, name))
    elif command in ('refs', 'callers', 'class', 'msgs'):
        globals()['cmd_' + command](*args)
    else:
        raise SystemExit(__doc__)


main()
