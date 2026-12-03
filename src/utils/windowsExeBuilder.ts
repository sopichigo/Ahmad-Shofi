/**
 * Builds a valid 64-bit Windows PE32+ GUI executable (.exe) in pure Node.js Buffer.
 * Launches ClipCraft AI directly in a standalone GPU-accelerated Edge app window
 * (falling back to the default system browser via ShellExecuteA if Edge is unavailable).
 */

function alignUp(value: number, alignment: number): number {
  return Math.ceil(value / alignment) * alignment;
}

function writeSectionName(buf: Buffer, offset: number, name: string) {
  buf.fill(0, offset, offset + 8);
  buf.write(name.slice(0, 8), offset, 'ascii');
}

export function buildWindowsLauncherExe(rawTargetUrl: string): Buffer {
  // Ensure clean, safe ASCII URL for Windows command-line / ShellExecuteA
  let safeUrl = 'http://localhost:3000/';
  try {
    const parsed = new URL(rawTargetUrl);
    if (parsed.protocol === 'http:' || parsed.protocol === 'https:') {
      safeUrl = parsed.toString();
    }
  } catch {
    // Keep fallback URL if invalid
  }

  // Strip quotes or control chars to avoid breaking --app="..." argument
  safeUrl = safeUrl.replace(/["\r\n\0]/g, '');

  const IMAGE_BASE = 0x0000000140000000n;
  const SECTION_ALIGNMENT = 0x1000;
  const FILE_ALIGNMENT = 0x0200;

  const RVA_TEXT = 0x1000;
  const RVA_RDATA = 0x2000;
  const RVA_DATA = 0x3000;

  // --- 1. Build .data section (null-terminated ASCII strings) ---
  const strOpen = Buffer.from('open\0', 'ascii');
  const strEdge = Buffer.from('msedge.exe\0', 'ascii');
  const strEdgeArgs = Buffer.from(`--app="${safeUrl}" --enable-gpu-rasterization\0`, 'ascii');
  const strUrl = Buffer.from(`${safeUrl}\0`, 'ascii');

  const offOpen = 0;
  const offEdge = offOpen + strOpen.length;
  const offEdgeArgs = offEdge + strEdge.length;
  const offUrl = offEdgeArgs + strEdgeArgs.length;
  const rawDataSize = offUrl + strUrl.length;

  const dataRawSizeAligned = alignUp(Math.max(1, rawDataSize), FILE_ALIGNMENT);
  const dataVirtualAligned = alignUp(Math.max(1, rawDataSize), SECTION_ALIGNMENT);
  const dataBuf = Buffer.alloc(dataRawSizeAligned, 0);
  strOpen.copy(dataBuf, offOpen);
  strEdge.copy(dataBuf, offEdge);
  strEdgeArgs.copy(dataBuf, offEdgeArgs);
  strUrl.copy(dataBuf, offUrl);

  const rvaStrOpen = RVA_DATA + offOpen;
  const rvaStrEdge = RVA_DATA + offEdge;
  const rvaStrEdgeArgs = RVA_DATA + offEdgeArgs;
  const rvaStrUrl = RVA_DATA + offUrl;

  // --- 2. Build .rdata section (Import Directory, ILT, IAT, DLL & Function Names) ---
  const rdataBuf = Buffer.alloc(FILE_ALIGNMENT, 0);
  const RVA_ILT_K32 = RVA_RDATA + 0x40;
  const RVA_ILT_SHL = RVA_RDATA + 0x50;
  const RVA_IAT_K32 = RVA_RDATA + 0x60; // ExitProcess slot
  const RVA_IAT_SHL = RVA_RDATA + 0x70; // ShellExecuteA slot
  const RVA_NAME_K32 = RVA_RDATA + 0x90;
  const RVA_NAME_SHL = RVA_RDATA + 0xA0;
  const RVA_HINT_EXIT = RVA_RDATA + 0xB0;
  const RVA_HINT_SHELL = RVA_RDATA + 0xC0;

  // Import Descriptor 0: KERNEL32.dll
  rdataBuf.writeUInt32LE(RVA_ILT_K32, 0x00);
  rdataBuf.writeUInt32LE(RVA_NAME_K32, 0x0C);
  rdataBuf.writeUInt32LE(RVA_IAT_K32, 0x10);

  // Import Descriptor 1: SHELL32.dll
  rdataBuf.writeUInt32LE(RVA_ILT_SHL, 0x14 + 0x00);
  rdataBuf.writeUInt32LE(RVA_NAME_SHL, 0x14 + 0x0C);
  rdataBuf.writeUInt32LE(RVA_IAT_SHL, 0x14 + 0x10);

  // ILT & IAT entries (64-bit RVA to IMAGE_IMPORT_BY_NAME)
  rdataBuf.writeBigUInt64LE(BigInt(RVA_HINT_EXIT), 0x40);
  rdataBuf.writeBigUInt64LE(BigInt(RVA_HINT_SHELL), 0x50);
  rdataBuf.writeBigUInt64LE(BigInt(RVA_HINT_EXIT), 0x60);
  rdataBuf.writeBigUInt64LE(BigInt(RVA_HINT_SHELL), 0x70);

  // Strings & Hint/Name entries
  rdataBuf.write('KERNEL32.dll\0', 0x90, 'ascii');
  rdataBuf.write('SHELL32.dll\0', 0xA0, 'ascii');
  rdataBuf.writeUInt16LE(0, 0xB0);
  rdataBuf.write('ExitProcess\0', 0xB2, 'ascii');
  rdataBuf.writeUInt16LE(0, 0xC0);
  rdataBuf.write('ShellExecuteA\0', 0xC2, 'ascii');

  const rdataVirtualSize = 0xD2;

  // --- 3. Assemble .text section (x86-64 GUI entry point) ---
  const code: number[] = [];
  const pushBytes = (...bytes: number[]) => code.push(...bytes);
  const pushInt32 = (val: number) => {
    const tmp = Buffer.alloc(4);
    tmp.writeInt32LE(val, 0);
    code.push(tmp[0], tmp[1], tmp[2], tmp[3]);
  };
  const emitRipDisp32 = (prefix: number[], targetRva: number) => {
    pushBytes(...prefix);
    const nextIpRva = RVA_TEXT + code.length + 4;
    pushInt32(targetRva - nextIpRva);
  };

  // sub rsp, 0x38 (keeps 16-byte stack alignment + 32B shadow space + 2 stack args)
  pushBytes(0x48, 0x83, 0xEC, 0x38);

  // Call 1: ShellExecuteA(NULL, "open", "msedge.exe", strEdgeArgs, NULL, SW_SHOWNORMAL=1)
  pushBytes(0x31, 0xC9); // xor ecx, ecx
  emitRipDisp32([0x48, 0x8D, 0x15], rvaStrOpen);     // lea rdx, [rip + strOpen]
  emitRipDisp32([0x4C, 0x8D, 0x05], rvaStrEdge);     // lea r8,  [rip + strEdge]
  emitRipDisp32([0x4C, 0x8D, 0x0D], rvaStrEdgeArgs); // lea r9,  [rip + strEdgeArgs]
  pushBytes(0x48, 0xC7, 0x44, 0x24, 0x20, 0x00, 0x00, 0x00, 0x00); // mov qword [rsp+0x20], 0
  pushBytes(0xC7, 0x44, 0x24, 0x28, 0x01, 0x00, 0x00, 0x00);       // mov dword [rsp+0x28], 1
  emitRipDisp32([0xFF, 0x15], RVA_IAT_SHL);          // call [ShellExecuteA]

  // if ((unsigned)rax > 32) goto exit
  pushBytes(0x48, 0x83, 0xF8, 0x20); // cmp rax, 32
  pushBytes(0x77, 0x00);             // ja short exit (patch rel8 below)
  const jgPatchIdx = code.length - 1;
  const afterJgRva = code.length;

  // Fallback Call 2: ShellExecuteA(NULL, "open", strUrl, NULL, NULL, SW_SHOWNORMAL=1)
  pushBytes(0x31, 0xC9);                             // xor ecx, ecx
  emitRipDisp32([0x48, 0x8D, 0x15], rvaStrOpen);     // lea rdx, [rip + strOpen]
  emitRipDisp32([0x4C, 0x8D, 0x05], rvaStrUrl);      // lea r8,  [rip + strUrl]
  pushBytes(0x45, 0x31, 0xC9);                       // xor r9d, r9d
  pushBytes(0x48, 0xC7, 0x44, 0x24, 0x20, 0x00, 0x00, 0x00, 0x00); // mov qword [rsp+0x20], 0
  pushBytes(0xC7, 0x44, 0x24, 0x28, 0x01, 0x00, 0x00, 0x00);       // mov dword [rsp+0x28], 1
  emitRipDisp32([0xFF, 0x15], RVA_IAT_SHL);          // call [ShellExecuteA]

  // exit: ExitProcess(0)
  const exitOffset = code.length;
  code[jgPatchIdx] = exitOffset - afterJgRva;
  pushBytes(0x31, 0xC9);                     // xor ecx, ecx
  emitRipDisp32([0xFF, 0x15], RVA_IAT_K32);  // call [ExitProcess]
  pushBytes(0x48, 0x83, 0xC4, 0x38);         // add rsp, 0x38
  pushBytes(0xC3);                           // ret

  const textBuf = Buffer.alloc(FILE_ALIGNMENT, 0);
  Buffer.from(code).copy(textBuf, 0);

  // --- 4. Build PE Headers (0x400 bytes) ---
  const SIZE_OF_HEADERS = 0x400;
  const PTR_RAW_TEXT = 0x400;
  const PTR_RAW_RDATA = PTR_RAW_TEXT + FILE_ALIGNMENT; // 0x600
  const PTR_RAW_DATA = PTR_RAW_RDATA + FILE_ALIGNMENT; // 0x800
  const SIZE_OF_IMAGE = RVA_DATA + dataVirtualAligned; // 0x4000 (for normal URLs)

  const headerBuf = Buffer.alloc(SIZE_OF_HEADERS, 0);

  // DOS Header (64 bytes)
  headerBuf.writeUInt16LE(0x5A4D, 0x00); // 'MZ'
  headerBuf.writeUInt32LE(0x0080, 0x3C); // e_lfanew -> 0x80

  // PE Signature
  headerBuf.write('PE\0\0', 0x80, 'ascii');

  // IMAGE_FILE_HEADER (20 bytes @ 0x84)
  headerBuf.writeUInt16LE(0x8664, 0x84); // Machine: AMD64
  headerBuf.writeUInt16LE(3, 0x86);      // NumberOfSections: 3
  headerBuf.writeUInt16LE(0x00F0, 0x94); // SizeOfOptionalHeader: 240
  headerBuf.writeUInt16LE(0x0023, 0x96); // Characteristics: RELOCS_STRIPPED | EXECUTABLE_IMAGE | LARGE_ADDRESS_AWARE

  // IMAGE_OPTIONAL_HEADER64 (240 bytes @ 0x98)
  const opt = 0x98;
  headerBuf.writeUInt16LE(0x020B, opt + 0);  // Magic: PE32+
  headerBuf.writeUInt8(14, opt + 2);         // MajorLinkerVersion
  headerBuf.writeUInt32LE(FILE_ALIGNMENT, opt + 4); // SizeOfCode
  headerBuf.writeUInt32LE(FILE_ALIGNMENT + dataRawSizeAligned, opt + 8); // SizeOfInitializedData
  headerBuf.writeUInt32LE(RVA_TEXT, opt + 16); // AddressOfEntryPoint
  headerBuf.writeUInt32LE(RVA_TEXT, opt + 20); // BaseOfCode
  headerBuf.writeBigUInt64LE(IMAGE_BASE, opt + 24); // ImageBase
  headerBuf.writeUInt32LE(SECTION_ALIGNMENT, opt + 32); // SectionAlignment
  headerBuf.writeUInt32LE(FILE_ALIGNMENT, opt + 36);    // FileAlignment
  headerBuf.writeUInt16LE(6, opt + 40); // MajorOperatingSystemVersion
  headerBuf.writeUInt16LE(1, opt + 44); // MajorImageVersion
  headerBuf.writeUInt16LE(6, opt + 48); // MajorSubsystemVersion
  headerBuf.writeUInt32LE(SIZE_OF_IMAGE, opt + 56);   // SizeOfImage
  headerBuf.writeUInt32LE(SIZE_OF_HEADERS, opt + 60); // SizeOfHeaders
  headerBuf.writeUInt16LE(2, opt + 68);      // Subsystem: IMAGE_SUBSYSTEM_WINDOWS_GUI
  headerBuf.writeUInt16LE(0x8100, opt + 70); // DllCharacteristics: NX_COMPAT | TERMINAL_SERVER_AWARE
  headerBuf.writeBigUInt64LE(0x100000n, opt + 72); // SizeOfStackReserve
  headerBuf.writeBigUInt64LE(0x1000n, opt + 80);   // SizeOfStackCommit
  headerBuf.writeBigUInt64LE(0x100000n, opt + 88); // SizeOfHeapReserve
  headerBuf.writeBigUInt64LE(0x1000n, opt + 96);   // SizeOfHeapCommit
  headerBuf.writeUInt32LE(16, opt + 108);          // NumberOfRvaAndSizes

  // DataDirectory[1]: Import Table (offset opt + 112 + 1*8 = opt + 120)
  headerBuf.writeUInt32LE(RVA_RDATA, opt + 120);
  headerBuf.writeUInt32LE(60, opt + 124);

  // DataDirectory[12]: IAT (offset opt + 112 + 12*8 = opt + 208)
  headerBuf.writeUInt32LE(RVA_IAT_K32, opt + 208);
  headerBuf.writeUInt32LE(32, opt + 212);

  // Section Table (3 * 40 bytes @ 0x188)
  const secBase = 0x188;

  // Section 1: .text
  writeSectionName(headerBuf, secBase, '.text');
  headerBuf.writeUInt32LE(code.length, secBase + 8);
  headerBuf.writeUInt32LE(RVA_TEXT, secBase + 12);
  headerBuf.writeUInt32LE(FILE_ALIGNMENT, secBase + 16);
  headerBuf.writeUInt32LE(PTR_RAW_TEXT, secBase + 20);
  headerBuf.writeUInt32LE(0x60000020, secBase + 36); // CNT_CODE | MEM_EXECUTE | MEM_READ

  // Section 2: .rdata
  const s2 = secBase + 40;
  writeSectionName(headerBuf, s2, '.rdata');
  headerBuf.writeUInt32LE(rdataVirtualSize, s2 + 8);
  headerBuf.writeUInt32LE(RVA_RDATA, s2 + 12);
  headerBuf.writeUInt32LE(FILE_ALIGNMENT, s2 + 16);
  headerBuf.writeUInt32LE(PTR_RAW_RDATA, s2 + 20);
  headerBuf.writeUInt32LE(0x40000040, s2 + 36); // CNT_INITIALIZED_DATA | MEM_READ

  // Section 3: .data
  const s3 = secBase + 80;
  writeSectionName(headerBuf, s3, '.data');
  headerBuf.writeUInt32LE(rawDataSize, s3 + 8);
  headerBuf.writeUInt32LE(RVA_DATA, s3 + 12);
  headerBuf.writeUInt32LE(dataRawSizeAligned, s3 + 16);
  headerBuf.writeUInt32LE(PTR_RAW_DATA, s3 + 20);
  headerBuf.writeUInt32LE(0xC0000040, s3 + 36); // CNT_INITIALIZED_DATA | MEM_READ | MEM_WRITE

  return Buffer.concat([headerBuf, textBuf, rdataBuf, dataBuf]);
}
