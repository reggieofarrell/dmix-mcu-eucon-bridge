// Native Windows MIDI adapter for the S3 bridge. Build with MinGW-w64.
#define WIN32_LEAN_AND_MEAN
#include <windows.h>
#include <mmsystem.h>
#include <wchar.h>
#include "mcu-pipe.h"

typedef struct {
    wchar_t inName[MAXPNAMELEN], outName[MAXPNAMELEN];
    UINT inId, outId;
    HMIDIIN input;
    HMIDIOUT output;
    HANDLE inputLock, outputLock, outputEvent;
    MIDIHDR header;
    uint8_t payload[16];
} Port;

static Port ports[2];
static int count;
static DWORD inputThreadId;
static HANDLE queueReady;
static HWND checkWindow;
static const UINT checkMidiMessage=WM_APP+1;

static LRESULT CALLBACK checkWindowProc(HWND window, UINT message, WPARAM wParam, LPARAM lParam) {
    static unsigned long received[2];
    static HWND status;
    if (message==WM_CREATE) {
        CreateWindowW(L"STATIC",L"Keep this window in front. Press Select on strip 1, then strip 16.",
                      WS_CHILD|WS_VISIBLE,16,12,550,24,window,NULL,NULL,NULL);
        status=CreateWindowW(L"STATIC",L"Waiting for MIDI input.",
                             WS_CHILD|WS_VISIBLE,16,44,550,52,window,NULL,NULL,NULL);
        return status ? 0 : -1;
    }
    if (message==checkMidiMessage && wParam<2) {
        int port=(int)wParam;
        DWORD data=(DWORD)lParam;
        wchar_t detail[240];
        received[port]++;
        swprintf(detail,240,L"Primary: %lu messages     Extender: %lu messages\r\nLast input: %ls     MIDI: %02X %02X %02X",
                 received[0],received[1],ports[port].inName,(unsigned)data&255,(unsigned)(data>>8)&127,(unsigned)(data>>16)&127);
        SetWindowTextW(status,detail);
        return 0;
    }
    if (message==WM_DESTROY) {PostQuitMessage(0);return 0;}
    return DefWindowProcW(window,message,wParam,lParam);
}

static HWND createCheckWindow(void) {
    HINSTANCE instance=GetModuleHandleW(NULL);
    WNDCLASSW cls={0};
    cls.hInstance=instance;
    cls.lpfnWndProc=checkWindowProc;
    cls.lpszClassName=L"DMixSurfacePortCheck";
    cls.hbrBackground=(HBRUSH)(COLOR_WINDOW+1);
    cls.hCursor=LoadCursorW(NULL,MAKEINTRESOURCEW(32512));
    if (!RegisterClassW(&cls)) return NULL;
    return CreateWindowExW(WS_EX_APPWINDOW,cls.lpszClassName,L"dMix S3 Port Check",WS_OVERLAPPED|WS_CAPTION|WS_SYSMENU,
                         CW_USEDEFAULT,CW_USEDEFAULT,590,150,NULL,NULL,instance,NULL);
}


static bool showCheckWindow(void) {
    RECT work, bounds;
    UINT flags=SWP_NOSIZE|SWP_SHOWWINDOW;
    int x=0, y=0;
    if (SystemParametersInfoW(SPI_GETWORKAREA,0,&work,0) && GetWindowRect(checkWindow,&bounds)) {
        x=work.left+(work.right-work.left-(bounds.right-bounds.left))/2;
        y=work.top+(work.bottom-work.top-(bounds.bottom-bounds.top))/2;
    } else flags|=SWP_NOMOVE;
    ShowWindow(checkWindow,SW_RESTORE);
    if (!SetWindowPos(checkWindow,HWND_TOP,x,y,0,0,flags) || !IsWindowVisible(checkWindow)) {
        fputs("Could not show the S3 port check window.\n",stderr);
        return false;
    }
    UpdateWindow(checkWindow);
    SetForegroundWindow(checkWindow);
    return true;
}

static bool deviceName(bool input, UINT id, wchar_t *name) {
    if (input) {
        MIDIINCAPSW caps;
        if (midiInGetDevCapsW(id,&caps,sizeof(caps))) return false;
        wcscpy(name,caps.szPname);
    } else {
        MIDIOUTCAPSW caps;
        if (midiOutGetDevCapsW(id,&caps,sizeof(caps))) return false;
        wcscpy(name,caps.szPname);
    }
    return true;
}

static int findDevice(bool input, const wchar_t *wanted, bool list) {
    UINT total=input ? midiInGetNumDevs() : midiOutGetNumDevs();
    int found=-1;
    for (UINT id=0;id<total;id++) {
        wchar_t name[MAXPNAMELEN];
        if (!deviceName(input,id,name)) continue;
        if (list) {
            char utf8[4*MAXPNAMELEN];
            if (WideCharToMultiByte(CP_UTF8,0,name,-1,utf8,sizeof(utf8),NULL,NULL))
                printf("%s %u  %s\n",input ? "IN " : "OUT",id,utf8);
        } else if (!wcscmp(name,wanted)) {
            if (found>=0) return -2;
            found=(int)id;
        }
    }
    return found;
}

static bool portsValid(void) {
    for (int i=0;i<count;i++) {
        Port *p=&ports[i];
        if (findDevice(true,p->inName,false)!=(int)p->inId ||
            findDevice(false,p->outName,false)!=(int)p->outId) return false;
    }
    return true;
}

static HANDLE reserve(bool input, UINT id) {
    wchar_t name[96];
    swprintf(name,96,L"Local\\dMixSurfaceBridge-%ls-%u",input ? L"in" : L"out",id);
    HANDLE handle=CreateMutexW(NULL,FALSE,name);
    if (handle && GetLastError()==ERROR_ALREADY_EXISTS) {
        CloseHandle(handle);
        return NULL;
    }
    return handle;
}

static DWORD WINAPI receive(LPVOID unused) {
    (void)unused;
    MSG msg;
    PeekMessageW(&msg,NULL,0,0,PM_NOREMOVE);
    SetEvent(queueReady);
    while (GetMessageW(&msg,NULL,0,0)>0) {
        if (msg.message!=MM_MIM_DATA) continue;
        DWORD data=(DWORD)msg.lParam;
        for (int i=0;i<count;i++) {
            if ((HMIDIIN)msg.wParam!=ports[i].input) continue;
            if (checkWindow && (data&255)>=0x80 && (data&255)<0xf0) {
                printf("IN %u raw %02X %02X %02X\n",ports[i].inId,(unsigned)data&255,(unsigned)(data>>8)&127,(unsigned)(data>>16)&127);
                PostMessageW(checkWindow,checkMidiMessage,(WPARAM)i,(LPARAM)data);
            }
            mcuInput(count==2,i*8,data&255,(data>>8)&127,(data>>16)&127,(uint64_t)msg.time*1000000);
        }
    }
    return 0;
}

static bool sendBytes(int slot, const uint8_t *bytes, size_t size) {
    Port *p=&ports[slot];
    if (size<=3) {
        DWORD packed=bytes[0] | ((DWORD)bytes[1]<<8);
        if (size==3) packed |= (DWORD)bytes[2]<<16;
        return midiOutShortMsg(p->output,packed)==MMSYSERR_NOERROR;
    }
    if (size>sizeof(p->payload)) return false;
    memcpy(p->payload,bytes,size);
    MIDIHDR *h=&p->header;
    memset(h,0,sizeof(*h));
    h->lpData=(LPSTR)p->payload;
    h->dwBufferLength=(DWORD)size;
    if (midiOutPrepareHeader(p->output,h,sizeof(*h))) return false;
    ResetEvent(p->outputEvent);
    if (midiOutLongMsg(p->output,h,sizeof(*h))) return false;
    ULONGLONG deadline=GetTickCount64()+2000;
    while (!(h->dwFlags & MHDR_DONE)) {
        ULONGLONG now=GetTickCount64();
        if (now>=deadline || WaitForSingleObject(p->outputEvent,(DWORD)(deadline-now))!=WAIT_OBJECT_0) return false;
    }
    return midiOutUnprepareHeader(p->output,h,sizeof(*h))==MMSYSERR_NOERROR;
}

static int resolve(Port *p, const wchar_t *pair, bool listen) {
    const wchar_t *bar=wcschr(pair,L'|');
    size_t inLen=bar ? (size_t)(bar-pair) : wcslen(pair);
    const wchar_t *out=bar ? bar+1 : pair;
    if (!inLen || inLen>=MAXPNAMELEN || !*out || wcslen(out)>=MAXPNAMELEN) return 2;
    wmemcpy(p->inName,pair,inLen);
    wcscpy(p->outName,out);
    int inId=findDevice(true,p->inName,false);
    int outId=listen ? 0 : findDevice(false,p->outName,false);
    if (inId<0 || outId<0) {
        fputs("Selected MIDI endpoint missing or ambiguous. Use --list to check the names.\n",stderr);
        return inId==-2 || outId==-2 ? 2 : 3;
    }
    p->inId=(UINT)inId;
    p->outId=(UINT)outId;
    return 0;
}

static int openOutput(Port *p) {
    p->outputLock=reserve(false,p->outId);
    if (!p->outputLock) return 7;
    p->outputEvent=CreateEventW(NULL,FALSE,FALSE,NULL);
    if (!p->outputEvent) return 4;
    MMRESULT result=midiOutOpen(&p->output,p->outId,(DWORD_PTR)p->outputEvent,0,CALLBACK_EVENT);
    if (result) fprintf(stderr,"Could not open OUT %u (WinMM %u).\n",p->outId,(unsigned)result);
    return result ? 4 : 0;
}

static void closeOutput(Port *p) {
    if (p->output) {
        if (p->header.dwFlags & MHDR_PREPARED) {
            midiOutReset(p->output);
            midiOutUnprepareHeader(p->output,&p->header,sizeof(p->header));
        }
        midiOutClose(p->output);
    }
    if (p->outputEvent) CloseHandle(p->outputEvent);
    if (p->outputLock) CloseHandle(p->outputLock);
}

// The foreground port check can own the inputs while a second diagnostic sends feedback.
static bool outputsValid(void) {
    for (int i=0;i<2;i++)
        if (findDevice(false,ports[i].outName,false)!=(int)ports[i].outId) return false;
    return true;
}

static int feedbackOnly(wchar_t **names) {
    int status=0;
    for (int i=0;i<2;i++) {
        Port *p=&ports[i];
        int id=findDevice(false,names[i],false);
        if (id<0 || (i && (UINT)id==ports[0].outId)) {status=3;break;}
        wcscpy(p->outName,names[i]); // A match fits the WinMM device-name buffer.
        p->outId=(UINT)id;
        status=openOutput(p);
        if (status) break;
    }
    if (!status) {
        puts("ready");
        status=mcuFeedback(true,false,outputsValid,sendBytes);
    }
    for (int i=0;i<2;i++) closeOutput(&ports[i]);
    return status;
}

static int openPorts(bool listen) {
    for (int i=0;i<count;i++) {
        Port *p=&ports[i];
        p->inputLock=reserve(true,p->inId);
        if (!p->inputLock) {
            fputs("Another dMix helper has a selected MIDI endpoint open.\n",stderr);
            return 7;
        }
        if (midiInOpen(&p->input,p->inId,inputThreadId,0,CALLBACK_THREAD)) return 4;
        if (!listen) {
            int status=openOutput(p);
            if (status) return status;
        }
    }
    for (int i=0;i<count;i++) if (midiInStart(ports[i].input)) return 4;
    return 0;
}

static bool chooseInput(const char *role, Port *port) {
    char line[64], extra;
    unsigned id;
    printf("Enter the IN number for the %s port: ",role);
    if (!fgets(line,sizeof(line),stdin) || sscanf(line," %u %c",&id,&extra)!=1 ||
        id>=midiInGetNumDevs() || !deviceName(true,id,port->inName)) return false;
    port->inId=id;
    return true;
}

int wmain(int argc, wchar_t **argv) {
    SetConsoleOutputCP(CP_UTF8);
    setvbuf(stdout,NULL,_IONBF,0);
    if (argc==2 && !wcscmp(argv[1],L"--list")) {
        findDevice(true,NULL,true);
        findDevice(false,NULL,true);
        return 0;
    }
    if (argc==4 && !wcscmp(argv[1],L"--feedback-only")) return feedbackOnly(argv+2);
    bool check=argc==2 && !wcscmp(argv[1],L"--check");
    bool listen=check || (argc>1 && !wcscmp(argv[1],L"--listen"));
    count=check ? 2 : argc-1-(int)listen;
    if (count<1 || count>2) {
        fputs("Usage: midi-pipe --list | --check | --feedback-only OUT1 OUT2 | [--listen] PRIMARY [EXTENDER]\n",stderr);
        return 2;
    }
    if (check) {
        puts("dMix S3 Port Check v3");
        findDevice(true,NULL,true);
        findDevice(false,NULL,true);
        if (!chooseInput("primary (strips 1-8)",&ports[0]) ||
            !chooseInput("extender (strips 9-16)",&ports[1])) return 2;
    } else for (int i=0;i<count;i++) {
        int status=resolve(&ports[i],argv[1+listen+i],listen);
        if (status) return status;
    }
    if (count==2 && (ports[0].inId==ports[1].inId || (!listen && ports[0].outId==ports[1].outId))) return 2;
    if (check) {
        checkWindow=createCheckWindow();
        if (!checkWindow) {fputs("Could not create the port check window.\n",stderr);return 4;}
    }
    queueReady=CreateEventW(NULL,FALSE,FALSE,NULL);
    if (!queueReady) return 4;
    HANDLE thread=CreateThread(NULL,0,receive,NULL,0,&inputThreadId);
    if (!thread || WaitForSingleObject(queueReady,3000)!=WAIT_OBJECT_0) return 4;
    int result=openPorts(listen);
    if (!result && check && !showCheckWindow()) result=4;
    if (!result) {
        puts("ready");
        if (check) {
            puts("Click dMix S3 Port Check and keep it in front. Close that window to finish.");
            puts(GetForegroundWindow()==checkWindow ? "Port check window has focus." : "Use Alt+Tab to focus dMix S3 Port Check.");
            MSG msg;
            while (GetMessageW(&msg,NULL,0,0)>0) {
                TranslateMessage(&msg);
                DispatchMessageW(&msg);
            }
        } else if (listen) {
            fputs("Listening for surface gestures. Press Enter to finish.\n",stderr);
            getchar();
        } else {
            wchar_t trace[2];
            bool traceCycles=GetEnvironmentVariableW(L"DMIX_TRACE_SEND_LABELS",trace,2)==1 && trace[0]==L'1';
            result=mcuFeedback(count==2,traceCycles,portsValid,sendBytes);
        }
    }
    for (int i=0;i<count;i++) if (ports[i].input) midiInStop(ports[i].input);
    PostThreadMessageW(inputThreadId,WM_QUIT,0,0);
    WaitForSingleObject(thread,INFINITE);
    for (int i=0;i<count;i++) {
        Port *p=&ports[i];
        if (p->input) midiInClose(p->input);
        closeOutput(p);
        if (p->inputLock) CloseHandle(p->inputLock);
    }
    CloseHandle(queueReady);
    CloseHandle(thread);
    return result;
}
