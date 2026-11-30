// Builds a valid 64-bit Windows PE32+ GUI executable (Chronometer.exe)
// that silently locates app\host.ps1 in its directory and launches PowerShell hidden.

function alignUp(value: number, alignment: number): number {
  return Math.ceil(value / alignment) * alignment;
}

function encodeUtf16LeNull(str: string): Buffer {
  return Buffer.from(`${str}\0`, 'utf16le');
}

function encodeAsciiNull(str: string): Buffer {
  return Buffer.from(`${str}\0`, 'ascii');
}

interface Rel32Patch {
  offset: number; // byte offset inside .text where 4-byte disp32 sits
  target: string; // label name or RVA key
  isRva: boolean;
}

export function buildChronometerExe(): Buffer {
  const IMAGE_BASE = 0x0000000140000000n;
  const SECTION_ALIGNMENT = 0x1000;
  const FILE_ALIGNMENT = 0x0200;
  const HEADERS_SIZE = 0x0400;

  const TEXT_RVA = 0x1000;
  const RDATA_RVA = 0x2000;
  const RELOC_RVA = 0x3000;

  // --- 1. Construct .rdata section (IAT, Import Directory, ILT, Hint/Names, Strings) ---
  const rdataChunks: Buffer[] = [];
  let rdataCursor = 0;

  const pushRdata = (buf: Buffer, align = 1): number => {
    const pad = alignUp(rdataCursor, align) - rdataCursor;
    if (pad > 0) {
      rdataChunks.push(Buffer.alloc(pad));
      rdataCursor += pad;
    }
    const offset = rdataCursor;
    rdataChunks.push(buf);
    rdataCursor += buf.length;
    return offset;
  };

  const reserveRdata = (size: number, align = 8): number => {
    return pushRdata(Buffer.alloc(size), align);
  };

  // IAT for kernel32.dll (5 functions + null) and user32.dll (1 function + null)
  const iatKernel32Offset = reserveRdata(6 * 8, 8);
  const iatUser32Offset = reserveRdata(2 * 8, 8);
  const iatTotalBytes = rdataCursor - iatKernel32Offset;

  // Import Directory Table (3 descriptors * 20 bytes = 60 bytes)
  const importDirOffset = reserveRdata(3 * 20, 4);
  const importDirBytes = 3 * 20;

  // Import Lookup Table (ILT)
  const iltKernel32Offset = reserveRdata(6 * 8, 8);
  const iltUser32Offset = reserveRdata(2 * 8, 8);

  // DLL names
  const dllKernel32NameOffset = pushRdata(encodeAsciiNull('kernel32.dll'), 2);
  const dllUser32NameOffset = pushRdata(encodeAsciiNull('user32.dll'), 2);

  // Hint/Name entries
  const makeHintName = (name: string): number => {
    const nameBuf = encodeAsciiNull(name);
    const entry = Buffer.alloc(2 + nameBuf.length);
    entry.writeUInt16LE(0, 0);
    nameBuf.copy(entry, 2);
    return pushRdata(entry, 2);
  };

  const hnGetModuleFileNameW = makeHintName('GetModuleFileNameW');
  const hnGetFileAttributesW = makeHintName('GetFileAttributesW');
  const hnCreateProcessW = makeHintName('CreateProcessW');
  const hnCloseHandle = makeHintName('CloseHandle');
  const hnExitProcess = makeHintName('ExitProcess');
  const hnMessageBoxW = makeHintName('MessageBoxW');

  // UTF-16LE strings
  const strRelPs1Offset = pushRdata(encodeUtf16LeNull('app\\host.ps1'), 2);
  const strCmdPrefixOffset = pushRdata(
    encodeUtf16LeNull(
      'powershell.exe -STA -NoProfile -ExecutionPolicy Bypass -WindowStyle Hidden -File "'
    ),
    2
  );
  const strCmdSuffixOffset = pushRdata(encodeUtf16LeNull('"'), 2);
  const strTitleOffset = pushRdata(encodeUtf16LeNull('Chronometer'), 2);
  const strExtractErrOffset = pushRdata(
    encodeUtf16LeNull(
      'Будь ласка, розпакуйте ВСЮ папку Chronometer із ZIP-архіву перед запуском.\r\n\r\nPlease extract the entire Chronometer folder from the ZIP archive before launching.'
    ),
    2
  );
  const strLaunchErrOffset = pushRdata(
    encodeUtf16LeNull('Не вдалося запустити PowerShell (app\\host.ps1).'),
    2
  );

  const rdataRaw = Buffer.concat(rdataChunks);

  // Populate IAT & ILT RVAs
  const kernelHintRvas = [
    RDATA_RVA + hnGetModuleFileNameW,
    RDATA_RVA + hnGetFileAttributesW,
    RDATA_RVA + hnCreateProcessW,
    RDATA_RVA + hnCloseHandle,
    RDATA_RVA + hnExitProcess,
  ];
  kernelHintRvas.forEach((rva, i) => {
    rdataRaw.writeBigUInt64LE(BigInt(rva), iatKernel32Offset + i * 8);
    rdataRaw.writeBigUInt64LE(BigInt(rva), iltKernel32Offset + i * 8);
  });

  const user32HintRvas = [RDATA_RVA + hnMessageBoxW];
  user32HintRvas.forEach((rva, i) => {
    rdataRaw.writeBigUInt64LE(BigInt(rva), iatUser32Offset + i * 8);
    rdataRaw.writeBigUInt64LE(BigInt(rva), iltUser32Offset + i * 8);
  });

  // Populate Import Directory descriptors
  // Descriptor 0: kernel32.dll
  rdataRaw.writeUInt32LE(RDATA_RVA + iltKernel32Offset, importDirOffset + 0);
  rdataRaw.writeUInt32LE(RDATA_RVA + dllKernel32NameOffset, importDirOffset + 12);
  rdataRaw.writeUInt32LE(RDATA_RVA + iatKernel32Offset, importDirOffset + 16);

  // Descriptor 1: user32.dll
  rdataRaw.writeUInt32LE(RDATA_RVA + iltUser32Offset, importDirOffset + 20);
  rdataRaw.writeUInt32LE(RDATA_RVA + dllUser32NameOffset, importDirOffset + 32);
  rdataRaw.writeUInt32LE(RDATA_RVA + iatUser32Offset, importDirOffset + 36);

  const rvaMap: Record<string, number> = {
    iat_GetModuleFileNameW: RDATA_RVA + iatKernel32Offset + 0,
    iat_GetFileAttributesW: RDATA_RVA + iatKernel32Offset + 8,
    iat_CreateProcessW: RDATA_RVA + iatKernel32Offset + 16,
    iat_CloseHandle: RDATA_RVA + iatKernel32Offset + 24,
    iat_ExitProcess: RDATA_RVA + iatKernel32Offset + 32,
    iat_MessageBoxW: RDATA_RVA + iatUser32Offset + 0,
    str_rel_ps1: RDATA_RVA + strRelPs1Offset,
    str_cmd_prefix: RDATA_RVA + strCmdPrefixOffset,
    str_cmd_suffix: RDATA_RVA + strCmdSuffixOffset,
    str_title: RDATA_RVA + strTitleOffset,
    str_extract_err: RDATA_RVA + strExtractErrOffset,
    str_launch_err: RDATA_RVA + strLaunchErrOffset,
  };

  // --- 2. Assemble .text section (x86-64 Win64 GUI entrypoint) ---
  const codeBytes: number[] = [];
  const labels: Record<string, number> = {};
  const patches: Rel32Patch[] = [];

  const emit = (...bytes: number[]) => {
    codeBytes.push(...bytes);
  };
  const label = (name: string) => {
    labels[name] = codeBytes.length;
  };
  const emitDisp32Patch = (target: string, isRva: boolean) => {
    const offset = codeBytes.length;
    emit(0, 0, 0, 0);
    patches.push({ offset, target, isRva });
  };
  const callIat = (slotName: string) => {
    emit(0xff, 0x15); // call qword ptr [rip + disp32]
    emitDisp32Patch(slotName, true);
  };
  const leaRdxRip = (strName: string) => {
    emit(0x48, 0x8d, 0x15); // lea rdx, [rip + disp32]
    emitDisp32Patch(strName, true);
  };
  const leaR8Rip = (strName: string) => {
    emit(0x4c, 0x8d, 0x05); // lea r8, [rip + disp32]
    emitDisp32Patch(strName, true);
  };
  const callLabel = (lbl: string) => {
    emit(0xe8);
    emitDisp32Patch(lbl, false);
  };
  const jmpLabel = (lbl: string) => {
    emit(0xe9);
    emitDisp32Patch(lbl, false);
  };
  const jzLabel = (lbl: string) => {
    emit(0x0f, 0x84);
    emitDisp32Patch(lbl, false);
  };
  const jnzLabel = (lbl: string) => {
    emit(0x0f, 0x85);
    emitDisp32Patch(lbl, false);
  };

  // Entrypoint at .text+0
  // Stack frame layout (0x20D8 bytes -> RSP 16-byte aligned):
  //   [rsp+0x00..0x4F] outgoing shadow + stack params
  //   [rsp+0x50..0x67] PROCESS_INFORMATION pi (24B)
  //   [rsp+0x68..0xCF] STARTUPINFOW si (104B)
  //   [rsp+0xD0..0x8CF] baseDirBuf (1024 wchars)
  //   [rsp+0x8D0..0x10CF] psScriptBuf (1024 wchars)
  //   [rsp+0x10D0..0x20CF] cmdLineBuf (2048 wchars)
  emit(0x48, 0x81, 0xec, 0xd8, 0x20, 0x00, 0x00); // sub rsp, 0x20D8

  // Zero stack frame (0x20D0 / 8 = 0x41A qwords)
  emit(0x31, 0xc0); // xor eax, eax
  emit(0x48, 0x89, 0xe7); // mov rdi, rsp
  emit(0xb9, 0x1a, 0x04, 0x00, 0x00); // mov ecx, 0x41A
  emit(0xf3, 0x48, 0xab); // rep stosq

  // GetModuleFileNameW(NULL, baseDirBuf, 1024)
  emit(0x31, 0xc9); // xor ecx, ecx
  emit(0x48, 0x8d, 0x94, 0x24, 0xd0, 0x00, 0x00, 0x00); // lea rdx, [rsp + 0xD0]
  emit(0x41, 0xb8, 0x00, 0x04, 0x00, 0x00); // mov r8d, 1024
  callIat('iat_GetModuleFileNameW');
  emit(0x85, 0xc0); // test eax, eax
  jzLabel('extract_err');

  // Strip executable filename after last backslash in baseDirBuf
  emit(0x48, 0x8d, 0xb4, 0x24, 0xd0, 0x00, 0x00, 0x00); // lea rsi, [rsp + 0xD0]
  emit(0x89, 0xc1); // mov ecx, eax
  emit(0x48, 0x8d, 0x7c, 0x4e, 0xfe); // lea rdi, [rsi + rcx*2 - 2]
  label('find_slash');
  emit(0x66, 0x81, 0x3f, 0x5c, 0x00); // cmp word ptr [rdi], 0x005C ('\')
  jzLabel('found_slash');
  emit(0x48, 0x83, 0xef, 0x02); // sub rdi, 2
  emit(0xff, 0xc9); // dec ecx
  jnzLabel('find_slash');
  jmpLabel('extract_err');

  label('found_slash');
  emit(0x66, 0xc7, 0x47, 0x02, 0x00, 0x00); // mov word ptr [rdi + 2], 0

  // psScriptBuf = baseDirBuf + "app\\host.ps1"
  emit(0x48, 0x8d, 0x8c, 0x24, 0xd0, 0x08, 0x00, 0x00); // lea rcx, [rsp + 0x8D0]
  emit(0x48, 0x8d, 0x94, 0x24, 0xd0, 0x00, 0x00, 0x00); // lea rdx, [rsp + 0xD0]
  callLabel('append_wstr');
  emit(0x48, 0x89, 0xc1); // mov rcx, rax
  leaRdxRip('str_rel_ps1');
  callLabel('append_wstr');

  // Check GetFileAttributesW(psScriptBuf) != -1 and not directory
  emit(0x48, 0x8d, 0x8c, 0x24, 0xd0, 0x08, 0x00, 0x00); // lea rcx, [rsp + 0x8D0]
  callIat('iat_GetFileAttributesW');
  emit(0x83, 0xf8, 0xff); // cmp eax, -1
  jzLabel('extract_err');
  emit(0xa8, 0x10); // test al, 0x10 (FILE_ATTRIBUTE_DIRECTORY)
  jnzLabel('extract_err');

  // cmdLineBuf = prefix + psScriptBuf + suffix
  emit(0x48, 0x8d, 0x8c, 0x24, 0xd0, 0x10, 0x00, 0x00); // lea rcx, [rsp + 0x10D0]
  leaRdxRip('str_cmd_prefix');
  callLabel('append_wstr');
  emit(0x48, 0x89, 0xc1); // mov rcx, rax
  emit(0x48, 0x8d, 0x94, 0x24, 0xd0, 0x08, 0x00, 0x00); // lea rdx, [rsp + 0x8D0]
  callLabel('append_wstr');
  emit(0x48, 0x89, 0xc1); // mov rcx, rax
  leaRdxRip('str_cmd_suffix');
  callLabel('append_wstr');

  // STARTUPINFOW si ([rsp + 0x68]): si.cb = 0x68, si.dwFlags = STARTF_USESHOWWINDOW (1)
  emit(0xc7, 0x44, 0x24, 0x68, 0x68, 0x00, 0x00, 0x00); // mov dword ptr [rsp + 0x68], 0x68
  emit(0xc7, 0x84, 0x24, 0xa4, 0x00, 0x00, 0x00, 0x01, 0x00, 0x00, 0x00); // mov dword ptr [rsp + 0xA4], 1

  // CreateProcessW(NULL, cmdLineBuf, NULL, NULL, FALSE, CREATE_NO_WINDOW, NULL, baseDirBuf, &si, &pi)
  emit(0x31, 0xc9); // xor ecx, ecx
  emit(0x48, 0x8d, 0x94, 0x24, 0xd0, 0x10, 0x00, 0x00); // lea rdx, [rsp + 0x10D0]
  emit(0x45, 0x31, 0xc0); // xor r8d, r8d
  emit(0x45, 0x31, 0xc9); // xor r9d, r9d
  emit(0x48, 0xc7, 0x44, 0x24, 0x20, 0x00, 0x00, 0x00, 0x00); // mov qword ptr [rsp + 0x20], 0
  emit(0xc7, 0x44, 0x24, 0x28, 0x00, 0x00, 0x00, 0x08); // mov dword ptr [rsp + 0x28], 0x08000000
  emit(0x48, 0xc7, 0x44, 0x24, 0x30, 0x00, 0x00, 0x00, 0x00); // mov qword ptr [rsp + 0x30], 0
  emit(0x48, 0x8d, 0x84, 0x24, 0xd0, 0x00, 0x00, 0x00); // lea rax, [rsp + 0xD0]
  emit(0x48, 0x89, 0x44, 0x24, 0x38); // mov qword ptr [rsp + 0x38], rax
  emit(0x48, 0x8d, 0x44, 0x24, 0x68); // lea rax, [rsp + 0x68]
  emit(0x48, 0x89, 0x44, 0x24, 0x40); // mov qword ptr [rsp + 0x40], rax
  emit(0x48, 0x8d, 0x44, 0x24, 0x50); // lea rax, [rsp + 0x50]
  emit(0x48, 0x89, 0x44, 0x24, 0x48); // mov qword ptr [rsp + 0x48], rax
  callIat('iat_CreateProcessW');
  emit(0x85, 0xc0); // test eax, eax
  jzLabel('launch_err');

  // CloseHandle(pi.hProcess), CloseHandle(pi.hThread), ExitProcess(0)
  emit(0x48, 0x8b, 0x4c, 0x24, 0x50); // mov rcx, qword ptr [rsp + 0x50]
  callIat('iat_CloseHandle');
  emit(0x48, 0x8b, 0x4c, 0x24, 0x58); // mov rcx, qword ptr [rsp + 0x58]
  callIat('iat_CloseHandle');
  emit(0x31, 0xc9); // xor ecx, ecx
  callIat('iat_ExitProcess');

  label('extract_err');
  emit(0x31, 0xc9); // xor ecx, ecx
  leaRdxRip('str_extract_err');
  leaR8Rip('str_title');
  emit(0x41, 0xb9, 0x30, 0x00, 0x00, 0x00); // mov r9d, 0x30 (MB_OK | MB_ICONWARNING)
  callIat('iat_MessageBoxW');
  emit(0xb9, 0x01, 0x00, 0x00, 0x00); // mov ecx, 1
  callIat('iat_ExitProcess');

  label('launch_err');
  emit(0x31, 0xc9); // xor ecx, ecx
  leaRdxRip('str_launch_err');
  leaR8Rip('str_title');
  emit(0x41, 0xb9, 0x10, 0x00, 0x00, 0x00); // mov r9d, 0x10 (MB_OK | MB_ICONERROR)
  callIat('iat_MessageBoxW');
  emit(0xb9, 0x01, 0x00, 0x00, 0x00); // mov ecx, 1
  callIat('iat_ExitProcess');

  // Helper leaf function: RAX = append_wstr(RCX = dst, RDX = src)
  label('append_wstr');
  emit(0x0f, 0xb7, 0x02); // movzx eax, word ptr [rdx]
  emit(0x66, 0x89, 0x01); // mov word ptr [rcx], ax
  emit(0x66, 0x85, 0xc0); // test ax, ax
  emit(0x74, 0x0a); // jz +10 (to append_done)
  emit(0x48, 0x83, 0xc2, 0x02); // add rdx, 2
  emit(0x48, 0x83, 0xc1, 0x02); // add rcx, 2
  emit(0xeb, 0xeb); // jmp -21 (back to append_wstr)
  emit(0x48, 0x89, 0xc8); // mov rax, rcx
  emit(0xc3); // ret

  const textRaw = Buffer.from(codeBytes);

  // Patch all RIP-relative / branch rel32 displacements
  for (const patch of patches) {
    const nextIpRva = TEXT_RVA + patch.offset + 4;
    const targetRva = patch.isRva
      ? rvaMap[patch.target]
      : TEXT_RVA + labels[patch.target];
    if (targetRva === undefined) {
      throw new Error(`Unknown PE target: ${patch.target}`);
    }
    const rel = targetRva - nextIpRva;
    textRaw.writeInt32LE(rel, patch.offset);
  }

  // --- 3. Construct .reloc section (ASLR-compliant block with IMAGE_REL_BASED_ABSOLUTE no-ops) ---
  const relocRaw = Buffer.alloc(12);
  relocRaw.writeUInt32LE(TEXT_RVA, 0);
  relocRaw.writeUInt32LE(12, 4);

  // Compute section sizes and file offsets
  const textRawSize = alignUp(textRaw.length, FILE_ALIGNMENT);
  const rdataRawSize = alignUp(rdataRaw.length, FILE_ALIGNMENT);
  const relocRawSize = alignUp(relocRaw.length, FILE_ALIGNMENT);

  const textFileOffset = HEADERS_SIZE;
  const rdataFileOffset = textFileOffset + textRawSize;
  const relocFileOffset = rdataFileOffset + rdataRawSize;
  const totalFileSize = relocFileOffset + relocRawSize;

  const sizeOfImage =
    RELOC_RVA + alignUp(relocRaw.length, SECTION_ALIGNMENT);

  // Sanity check that sections don't overlap in virtual memory
  if (TEXT_RVA + textRaw.length > RDATA_RVA) {
    throw new Error('.text exceeded 4KB RVA window');
  }
  if (RDATA_RVA + rdataRaw.length > RELOC_RVA) {
    throw new Error('.rdata exceeded 4KB RVA window');
  }

  // --- 4. Assemble PE32+ Headers ---
  const pe = Buffer.alloc(totalFileSize);

  // DOS Header
  pe.write('MZ', 0, 'ascii');
  pe.writeUInt16LE(0x0090, 0x02); // Bytes on last page
  pe.writeUInt16LE(0x0003, 0x04); // Pages in file
  pe.writeUInt16LE(0x0004, 0x08); // Size of header in paragraphs
  pe.writeUInt16LE(0xffff, 0x0c); // Max extra paragraphs
  pe.writeUInt16LE(0x00b8, 0x10); // Initial SP
  pe.writeUInt16LE(0x0040, 0x18); // File address of relocation table
  pe.writeUInt32LE(0x0080, 0x3c); // e_lfanew -> PE signature at 0x80

  // Minimal 16-bit DOS stub at 0x40 (exits cleanly if ever run under DOS)
  const dosStub = Buffer.from([
    0x0e, 0x1f, 0xba, 0x0e, 0x00, 0xb4, 0x09, 0xcd, 0x21, 0xb8, 0x01, 0x4c,
    0xcd, 0x21,
  ]);
  dosStub.copy(pe, 0x40);
  pe.write('This program cannot be run in DOS mode.\r\n$', 0x4e, 'ascii');

  // PE Signature at 0x80
  const coffStart = 0x84;
  pe.write('PE\0\0', 0x80, 'ascii');

  // COFF File Header (20 bytes)
  pe.writeUInt16LE(0x8664, coffStart + 0); // Machine: IMAGE_FILE_MACHINE_AMD64
  pe.writeUInt16LE(3, coffStart + 2); // NumberOfSections: 3
  pe.writeUInt32LE(0, coffStart + 4); // TimeDateStamp
  pe.writeUInt32LE(0, coffStart + 8); // PointerToSymbolTable
  pe.writeUInt32LE(0, coffStart + 12); // NumberOfSymbols
  pe.writeUInt16LE(240, coffStart + 16); // SizeOfOptionalHeader (PE32+)
  pe.writeUInt16LE(0x0022, coffStart + 18); // Characteristics: EXECUTABLE_IMAGE | LARGE_ADDRESS_AWARE

  // Optional Header (PE32+, 240 bytes)
  const optStart = coffStart + 20;
  pe.writeUInt16LE(0x020b, optStart + 0); // Magic: PE32+
  pe.writeUInt8(14, optStart + 2); // MajorLinkerVersion
  pe.writeUInt8(0, optStart + 3); // MinorLinkerVersion
  pe.writeUInt32LE(textRawSize, optStart + 4); // SizeOfCode
  pe.writeUInt32LE(rdataRawSize + relocRawSize, optStart + 8); // SizeOfInitializedData
  pe.writeUInt32LE(0, optStart + 12); // SizeOfUninitializedData
  pe.writeUInt32LE(TEXT_RVA, optStart + 16); // AddressOfEntryPoint
  pe.writeUInt32LE(TEXT_RVA, optStart + 20); // BaseOfCode
  pe.writeBigUInt64LE(IMAGE_BASE, optStart + 24); // ImageBase
  pe.writeUInt32LE(SECTION_ALIGNMENT, optStart + 32); // SectionAlignment
  pe.writeUInt32LE(FILE_ALIGNMENT, optStart + 36); // FileAlignment
  pe.writeUInt16LE(6, optStart + 40); // MajorOperatingSystemVersion (Vista+)
  pe.writeUInt16LE(0, optStart + 42); // MinorOperatingSystemVersion
  pe.writeUInt16LE(1, optStart + 44); // MajorImageVersion
  pe.writeUInt16LE(0, optStart + 46); // MinorImageVersion
  pe.writeUInt16LE(6, optStart + 48); // MajorSubsystemVersion
  pe.writeUInt16LE(0, optStart + 50); // MinorSubsystemVersion
  pe.writeUInt32LE(0, optStart + 52); // Win32VersionValue
  pe.writeUInt32LE(sizeOfImage, optStart + 56); // SizeOfImage
  pe.writeUInt32LE(HEADERS_SIZE, optStart + 60); // SizeOfHeaders
  pe.writeUInt32LE(0, optStart + 64); // CheckSum
  pe.writeUInt16LE(2, optStart + 68); // Subsystem: IMAGE_SUBSYSTEM_WINDOWS_GUI
  pe.writeUInt16LE(0x8160, optStart + 70); // DllCharacteristics: HIGH_ENTROPY_VA | DYNAMIC_BASE | NX_COMPAT | TERMINAL_SERVER_AWARE
  pe.writeBigUInt64LE(0x100000n, optStart + 72); // SizeOfStackReserve (1 MB)
  pe.writeBigUInt64LE(0x10000n, optStart + 80); // SizeOfStackCommit (64 KB)
  pe.writeBigUInt64LE(0x100000n, optStart + 88); // SizeOfHeapReserve
  pe.writeBigUInt64LE(0x1000n, optStart + 96); // SizeOfHeapCommit
  pe.writeUInt32LE(0, optStart + 104); // LoaderFlags
  pe.writeUInt32LE(16, optStart + 108); // NumberOfRvaAndSizes

  // Data Directories (starts at optStart + 112)
  const ddStart = optStart + 112;
  // [1] Import Table
  pe.writeUInt32LE(RDATA_RVA + importDirOffset, ddStart + 1 * 8);
  pe.writeUInt32LE(importDirBytes, ddStart + 1 * 8 + 4);
  // [5] Base Relocation Table
  pe.writeUInt32LE(RELOC_RVA, ddStart + 5 * 8);
  pe.writeUInt32LE(relocRaw.length, ddStart + 5 * 8 + 4);
  // [12] IAT
  pe.writeUInt32LE(RDATA_RVA + iatKernel32Offset, ddStart + 12 * 8);
  pe.writeUInt32LE(iatTotalBytes, ddStart + 12 * 8 + 4);

  // Section Headers (3 * 40 bytes starting at optStart + 240)
  const writeSectionHeader = (
    idx: number,
    name: string,
    virtualSize: number,
    virtualAddress: number,
    sizeOfRawData: number,
    pointerToRawData: number,
    characteristics: number
  ) => {
    const off = optStart + 240 + idx * 40;
    pe.write(name.slice(0, 8), off, 'ascii');
    pe.writeUInt32LE(virtualSize, off + 8);
    pe.writeUInt32LE(virtualAddress, off + 12);
    pe.writeUInt32LE(sizeOfRawData, off + 16);
    pe.writeUInt32LE(pointerToRawData, off + 20);
    pe.writeUInt32LE(characteristics, off + 36);
  };

  writeSectionHeader(0, '.text', textRaw.length, TEXT_RVA, textRawSize, textFileOffset, 0x60000020);
  writeSectionHeader(1, '.rdata', rdataRaw.length, RDATA_RVA, rdataRawSize, rdataFileOffset, 0x40000040);
  writeSectionHeader(2, '.reloc', relocRaw.length, RELOC_RVA, relocRawSize, relocFileOffset, 0x42000040);

  // Copy section payloads
  textRaw.copy(pe, textFileOffset);
  rdataRaw.copy(pe, rdataFileOffset);
  relocRaw.copy(pe, relocFileOffset);

  return pe;
}
