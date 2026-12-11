"""Offline regression tests for receiving Studio's native View packets."""
import contextlib
import io
import json
import runpy
import unittest
from pathlib import Path

ViewFrames = runpy.run_path(str(Path(__file__).resolve().parents[1] / 'studio-groups.py'))['ViewFrames']


def frame(message):
    body = b'42'+json.dumps(['message', message]).encode()
    key = bytes([19, 251, 77, 90])
    size = bytes([128+len(body)]) if len(body)<126 else b'\xfe'+len(body).to_bytes(2,'big')
    return b'\x81'+size+key+bytes(v^key[i%4] for i,v in enumerate(body))


class ViewEvents(unittest.TestCase):
    def test_fragmented_batched_and_retransmitted_frames(self):
        args = {'idx':0,'unit':'E','ids':['i.'+str(i) for i in range(8)]+['r.0','r.2']}
        packet = frame({'cmd':'VIEW_GROUP','args':args})
        data = frame({'cmd':'SYNC_ID'})+packet
        reader = ViewFrames()
        output = io.StringIO()
        with contextlib.redirect_stdout(output):
            reader.consume(10,data[:7])
            reader.consume(10,data[:7])
            reader.consume(17,data[7:-4])
            reader.consume(10+len(data)-4,data[-4:])
            reader.consume(10+len(data),frame({'cmd':'VIEW_GROUP','args':{'idx':-1,'unit':'E','ids':None}}))
        self.assertEqual([json.loads(s) for s in output.getvalue().splitlines()],
                         [args,{'idx':-1,'unit':'E','ids':None}])

    def test_gap_invalidates_previous_assignment(self):
        reader=ViewFrames()
        packet=frame({'cmd':'OTHER'})
        output=io.StringIO()
        with contextlib.redirect_stdout(output):
            reader.consume(100,packet)
            reader.consume(101+len(packet),packet)
        self.assertEqual(output.getvalue(),'null\n')


if __name__=='__main__':
    unittest.main()
