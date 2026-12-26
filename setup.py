from setuptools import setup, find_packages

setup(
    name="sitelog-bridge",
    version="1.0.0",
    description="SITELOG BRIDGE — Cloud Dynasty paper-to-digital field reporting for construction payroll & cost codes",
    author="Cloud Dynasty",
    packages=find_packages(where="src"),
    package_dir={"": "src"},
    python_requires=">=3.10",
    install_requires=[
        "pandas>=1.5",
    ],
    extras_require={
        "ocr": ["pillow", "pytesseract"],
        "web": ["flask"],
    },
    entry_points={
        "console_scripts": [
            "sitelog=sitelog_bridge.cli:main",
        ],
    },
)