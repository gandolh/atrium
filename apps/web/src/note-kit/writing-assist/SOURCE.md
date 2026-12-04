# The handwriting reader's model

`latin-rec.onnx` is PaddleOCR's PP-OCRv5 Latin mobile line recognizer, unchanged.

- Hugging Face repository: `PaddlePaddle/latin_PP-OCRv5_mobile_rec_onnx`
- Revision: `89d3a50e2c27e2e7cceeab0e944c25c807d5db4f`
- File: `inference.onnx`, 8,042,023 bytes
- SHA-256: `7888113072263cb471b93f66dd5e2ad70548dc526fa1ace760d0d973dd121498`
- Licence: Apache-2.0, in `LICENSE` beside it

`latin-rec-dict.json` holds the 836 entries of `PostProcess.character_dict` from the same revision's `inference.yml`,
in their order, duplicates included. The model's output has 838 classes: the CTC blank, these 836, and a space.
