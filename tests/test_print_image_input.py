"""Disposable image fixtures; no OS spooler, camera or real printer calls."""
import base64
import importlib.util
import io
import os
from pathlib import Path
import unittest
from PIL import Image

source = Path(__file__).resolve().parents[1] / 'apps/hardware-bridge/printer/thermal_print.py'
spec = importlib.util.spec_from_file_location('print_fixture', source)
module = importlib.util.module_from_spec(spec)
spec.loader.exec_module(module)


class PrintImageTests(unittest.TestCase):
    def setUp(self):
        self.spooler = module.SilentPrinterSpooler.__new__(module.SilentPrinterSpooler)
        self.spooler.default_printer = 'disposable-fixture'
        self.paths = []
        def fake_spool(request):
            self.assertTrue(os.path.isfile(request.image_path))
            self.paths.append(request.image_path)
            return module.PrintJobResult(success=True, job_id='fixture', printer_name='fixture', copies=1, status='SPOOLED')
        self.spooler._print_silent_path = fake_spool

    def test_browser_png_is_decoded_then_removed(self):
        output = io.BytesIO()
        Image.new('RGB', (12, 24), 'blue').save(output, format='PNG')
        request = module.PrintJobRequest(image_path='data:image/png;base64,' + base64.b64encode(output.getvalue()).decode())
        self.assertTrue(self.spooler.print_silent(request).success)
        self.assertEqual(len(self.paths), 1)
        self.assertFalse(os.path.exists(self.paths[0]))

    def test_missing_photo_never_becomes_a_calibration_print(self):
        result = self.spooler.print_silent(module.PrintJobRequest(image_path='Z:/nonexistent-fixture/photo.png'))
        self.assertFalse(result.success)
        self.assertEqual(self.paths, [])

    def test_invalid_base64_or_format_never_reaches_the_spooler(self):
        for image in ['data:image/png;base64,not-base64', 'data:image/jpeg;base64,aGVsbG8=', 'data:image/png;base64,aGVsbG8=']:
            self.assertFalse(self.spooler.print_silent(module.PrintJobRequest(image_path=image)).success)
        self.assertEqual(self.paths, [])

if __name__ == '__main__':
    unittest.main()
